import { existsSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runAndroid } from '../../my-oc-qa/scripts/android.mjs';

export { agentDriver, execute, prepare, readRoute } from '../../my-oc-qa/scripts/android.mjs';

if(process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1])===fileURLToPath(import.meta.url)) {
  await runAndroid(process.argv.slice(2));
}
