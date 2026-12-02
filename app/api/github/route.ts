import {
  getGitHub,
  getGitHubRepos,
  githubClientId,
  setGitHub,
  type GitHubIntegration,
} from "@/lib/apps/integrations";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const integration = await getGitHub();
    if (url.searchParams.get("include") === "repos") {
      const repos = await getGitHubRepos();
      return Response.json({ integration, clientIdConfigured: !!githubClientId(), ...repos });
    }
    return Response.json({
      integration,
      clientIdConfigured: !!githubClientId(),
      total: 0,
      repositories: [],
      error: null,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: msg }, { status: 500 });
  }
}

/** Start the device flow (when a client id is configured) or save a PAT. */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const clientId = githubClientId();

    if (typeof body.token === "string" && body.token.trim()) {
      // Personal-access-token path — validate against api.github.com/user.
      const token = body.token.trim();
      const res = await fetch("https://api.github.com/user", {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "Qube",
        },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        return Response.json(
          { error: res.status === 401 ? "GitHub rejected this token." : `GitHub API error ${res.status}` },
          { status: 400 },
        );
      }
      const user = (await res.json()) as { login: string; avatar_url?: string };
      const next: GitHubIntegration = {
        state: "connected",
        login: user.login,
        avatarUrl: user.avatar_url ?? null,
        token,
        tokenExpiresAt: null,
        lastError: null,
        connectedAt: Date.now(),
      };
      await setGitHub(next);
      return Response.json({ integration: next });
    }

    if (body.action === "cancel") {
      const gh = await getGitHub();
      await setGitHub({ ...gh, device: undefined });
      return Response.json({ ok: true });
    }

    if (body.action === "device-flow") {
      if (!clientId) {
        return Response.json(
          { error: "No GitHub OAuth client id configured (set QUBE_GITHUB_CLIENT_ID to enable device sign-in)." },
          { status: 400 },
        );
      }
      const res = await fetch("https://github.com/login/device/code", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": "Qube" },
        body: JSON.stringify({ client_id: clientId, scope: "repo read:user" }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        return Response.json({ error: `GitHub device flow unavailable (${res.status})` }, { status: 502 });
      }
      const answer = (await res.json()) as {
        device_code: string;
        user_code: string;
        verification_uri: string;
        expires_in: number;
        interval: number;
      };
      const gh = await getGitHub();
      const next: GitHubIntegration = {
        ...gh,
        state: "pending",
        device: {
          deviceCode: answer.device_code,
          userCode: answer.user_code,
          verificationUri: answer.verification_uri,
          expiresAt: Date.now() + (answer.expires_in ?? 900) * 1000,
          intervalMs: (answer.interval ?? 5) * 1000,
        },
        lastError: null,
      };
      await setGitHub(next);
      return Response.json({ integration: next });
    }

    if (body.action === "poll") {
      const gh = await getGitHub();
      if (gh.state !== "pending" || !gh.device) {
        return Response.json({ integration: gh });
      }
      const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": "Qube" },
        body: JSON.stringify({
          client_id: githubClientId(),
          device_code: gh.device.deviceCode,
          grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        }),
        signal: AbortSignal.timeout(15_000),
      });
      const answer = (await tokenRes.json()) as {
        access_token?: string;
        error?: string;
        error_description?: string;
        interval?: number;
      };
      if (answer.access_token) {
        const userRes = await fetch("https://api.github.com/user", {
          headers: {
            Authorization: `Bearer ${answer.access_token}`,
            Accept: "application/vnd.github+json",
            "User-Agent": "Qube",
          },
          signal: AbortSignal.timeout(15_000),
        });
        const user = (await userRes.json().catch(() => null)) as { login?: string; avatar_url?: string } | null;
        const next: GitHubIntegration = {
          state: "connected",
          login: user?.login ?? "github-user",
          avatarUrl: user?.avatar_url ?? null,
          token: answer.access_token,
          tokenExpiresAt: null,
          device: undefined,
          lastError: null,
          connectedAt: Date.now(),
        };
        await setGitHub(next);
        return Response.json({ integration: next });
      }
      if (answer.error === "authorization_pending" || answer.error === "slow_down") {
        return Response.json({ integration: gh });
      }
      const next: GitHubIntegration = {
        ...gh,
        state: "expired",
        device: undefined,
        lastError: answer.error_description || answer.error || "Sign-in failed",
      };
      await setGitHub(next);
      return Response.json({ integration: next });
    }

    return Response.json({ error: "unsupported action" }, { status: 400 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    await setGitHub({ state: "disconnected" });
    return Response.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: msg }, { status: 500 });
  }
}
