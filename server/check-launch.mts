import { codexHome, eligibleSession } from "./auth.mts";

// Other launch hooks can change CODEX_HOME after the Daybreak hook runs.
const session = await eligibleSession(codexHome(process.env));
if (!session || session.login !== process.env.PASEO_DAYBREAK_LOGIN) process.exitCode = 1;
