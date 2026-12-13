// WOD Athletic Club -> Strava
// Toutes les 15 min : cherche les activités récentes sur Strava et, selon leur type :
//  - HIIT          -> programme CrossTraining, titre "CrossTraining Athletic Club", type CrossFit
//  - Entraînement  -> programme Spé Hybrid,    titre "Spé Hybrid Athletic Club",    type inchangé
// La description reçoit le WOD du jour + le lien vers la page du club.

const CLUB_API = "https://app.athletic-club.org/api/index.php";
const STRAVA = "https://www.strava.com";
const PROGRAM_NAMES = {
  "crosstraining": "CrossTraining",
  "halt-rophilie": "Haltérophilie",
  "sp-hybrid": "Spé Hybrid",
  "sp-haltero": "Spé Haltero/Gym",
  "kids-teens": "Kids & Teens",
};
// Règles par type d'activité Strava (sport_type). Les autres types ne sont jamais modifiés.
//   program : programme du club à récupérer
//   name    : titre donné à l'activité
//   sport   : nouveau type Strava (null = on ne change pas le type)
function rules(env) {
  return {
    "HighIntensityIntervalTraining": {
      program: env.PROGRAM || "crosstraining",
      name: env.ACTIVITY_NAME || "CrossTraining Athletic Club",
      sport: env.STRAVA_SPORT || "Crossfit",
    },
    "Workout": {
      program: "sp-hybrid",
      name: "Spé Hybrid Athletic Club",
      sport: null,
    },
  };
}

export default {
  // Tâche planifiée (cron défini dans wrangler.toml)
  async scheduled(event, env, ctx) {
    ctx.waitUntil(run(env));
  },

  // Pages utiles : /auth (autorisation Strava, une seule fois), /callback, /run (test manuel)
  async fetch(request, env) {
    const url = new URL(request.url);
    const key = url.searchParams.get("key");

    if (url.pathname === "/auth") {
      if (key !== env.SETUP_KEY) return text("Clé invalide", 403);
      const redirect = `${url.origin}/callback`;
      const auth = new URL(`${STRAVA}/oauth/authorize`);
      auth.searchParams.set("client_id", env.STRAVA_CLIENT_ID);
      auth.searchParams.set("response_type", "code");
      auth.searchParams.set("redirect_uri", redirect);
      auth.searchParams.set("approval_prompt", "force");
      auth.searchParams.set("scope", "activity:read_all,activity:write");
      auth.searchParams.set("state", key);
      return Response.redirect(auth.toString(), 302);
    }

    if (url.pathname === "/callback") {
      if (url.searchParams.get("state") !== env.SETUP_KEY) return text("Clé invalide", 403);
      const code = url.searchParams.get("code");
      if (!code) return text("Autorisation refusée", 400);
      const tok = await tokenRequest(env, { grant_type: "authorization_code", code });
      await env.STRAVA_KV.put("refresh_token", tok.refresh_token);
      return text(`OK, compte Strava relié (${tok.athlete?.firstname ?? ""}). Tu peux fermer cette page.`);
    }

    if (url.pathname === "/run") {
      if (key !== env.SETUP_KEY) return text("Clé invalide", 403);
      const log = await run(env);
      return text(log.join("\n") || "Rien à faire");
    }

    return text("WOD -> Strava : en service");
  },
};

async function run(env) {
  const log = [];
  const byType = rules(env);
  const doneNames = Object.values(byType).map((r) => r.name);
  const access = await getAccessToken(env);

  // Activités des 2 derniers jours
  const after = Math.floor(Date.now() / 1000) - 2 * 86400;
  const list = await strava(access, `/api/v3/athlete/activities?after=${after}&per_page=30`);

  for (const act of list) {
    const rule = byType[act.sport_type || act.type];
    if (!rule) continue;
    if (doneNames.includes(act.name || "")) continue; // déjà traitée
    const program = rule.program;

    const date = (act.start_date_local || "").slice(0, 10); // AAAA-MM-JJ, heure locale
    const blocks = await getWod(date, program);
    if (!blocks || blocks.length === 0) {
      log.push(`${act.id} ${date} : pas de WOD publié, ignorée`);
      continue;
    }

    const name = rule.name;
    const link = `https://app.athletic-club.org/programming/?program=${encodeURIComponent(program)}`;
    const description = `${formatWod(blocks)}\n\nProgramme du club : ${link}`;

    await strava(access, `/api/v3/activities/${act.id}`, {
      method: "PUT",
      body: JSON.stringify(rule.sport ? { name, description, sport_type: rule.sport } : { name, description }),
    });
    log.push(`${act.id} ${date} : mise à jour -> ${name}`);
  }
  console.log(log.join("\n"));
  return log;
}

async function getWod(date, program) {
  const url = `${CLUB_API}?action=day&date=${date}&program=${encodeURIComponent(program)}`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`Site du club : HTTP ${res.status}`);
  const data = await res.json();
  return data?.day?.blocks || [];
}

function formatWod(blocks) {
  return blocks
    .map((b) => {
      const title = (b.title || "").trim();
      const content = (b.content || "").replace(/\r/g, "").trim();
      return content ? `${title}\n${content}` : title;
    })
    .join("\n\n");
}

// ---------- Strava ----------

async function getAccessToken(env) {
  const refresh = await env.STRAVA_KV.get("refresh_token");
  if (!refresh) throw new Error("Pas encore relié à Strava : ouvre /auth?key=...");
  const tok = await tokenRequest(env, { grant_type: "refresh_token", refresh_token: refresh });
  if (tok.refresh_token && tok.refresh_token !== refresh) {
    await env.STRAVA_KV.put("refresh_token", tok.refresh_token); // Strava peut le renouveler
  }
  return tok.access_token;
}

async function tokenRequest(env, params) {
  const res = await fetch(`${STRAVA}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: env.STRAVA_CLIENT_ID,
      client_secret: env.STRAVA_CLIENT_SECRET,
      ...params,
    }),
  });
  if (!res.ok) throw new Error(`Strava token : HTTP ${res.status} ${await res.text()}`);
  return res.json();
}

async function strava(access, path, init = {}) {
  const res = await fetch(`${STRAVA}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${access}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  if (!res.ok) throw new Error(`Strava ${path} : HTTP ${res.status} ${await res.text()}`);
  return res.json();
}

function text(body, status = 200) {
  return new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
