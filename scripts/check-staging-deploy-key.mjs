// Guard for the Netlify `staging` branch deploy: refuses to continue when
// CONVEX_DEPLOY_KEY targets the real production Convex deployment.
//
// `npx convex deploy --check-build-environment disable` turns off Convex's own
// check (staging uses a prod-type key of the separate `cautivapp-staging`
// project), so this script replaces that protection. Never prints the key.

import { pathToFileURL } from "node:url";

// Same parsing as the Convex CLI (`deploymentNameFromAdminKey`): the part before
// "|" is the prefix, and the deployment name is its last ":"-separated segment.
// Preview keys (`preview:team:project|...`) carry no deployment name.
export function deploymentNameFromKey(key) {
  const parts = key.split("|");
  if (parts.length === 1) return null;
  const prefixParts = parts[0].split(":");
  if (prefixParts[0] === "preview" && prefixParts.length === 3) return null;
  if (prefixParts[0] === "project") return null;
  const name = prefixParts.at(-1).trim();
  return name === "" ? null : name;
}

export function checkStagingDeployKey(env) {
  const key = (env.CONVEX_DEPLOY_KEY ?? "").trim();
  const production = (env.CONVEX_PRODUCTION_DEPLOYMENT ?? "").trim();

  if (production === "") {
    return {
      ok: false,
      message:
        "Falta CONVEX_PRODUCTION_DEPLOYMENT: no se puede verificar que el deploy de staging no apunte a producción. Debe estar definida en netlify.toml ([context.branch-deploy.environment]).",
    };
  }
  if (key === "") {
    return {
      ok: false,
      message:
        "Falta CONVEX_DEPLOY_KEY en el contexto Branch deploys de Netlify. Cargar la DEPLOY KEY del proyecto de Convex cautivapp-staging.",
    };
  }
  const deployment = deploymentNameFromKey(key);
  if (deployment === null) {
    return {
      ok: false,
      message:
        "CONVEX_DEPLOY_KEY no tiene un formato de deploy key de deployment válido. Cargar la DEPLOY KEY del proyecto de Convex cautivapp-staging en el contexto Branch deploys de Netlify.",
    };
  }
  if (deployment === production) {
    return {
      ok: false,
      deployment,
      message: `La CONVEX_DEPLOY_KEY del branch deploy apunta al deployment de PRODUCCIÓN (${deployment}). Staging no puede publicar ahí. Cargar la DEPLOY KEY de cautivapp-staging en el contexto Branch deploys de Netlify.`,
    };
  }
  return {
    ok: true,
    deployment,
    message: `El deploy de staging publicará en el deployment de Convex ${deployment} (distinto del de producción).`,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = checkStagingDeployKey(process.env);
  if (result.ok) {
    console.log(result.message);
  } else {
    console.error(`✖ ${result.message}`);
    process.exit(1);
  }
}
