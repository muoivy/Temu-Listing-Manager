import path from 'node:path';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';

const require=createRequire(import.meta.url);

/** Resolve project-local TypeScript first, then an installed global compiler.
 * Do not hard-code a particular machine's Node.js version or filesystem path.
 */
export function loadTypeScript() {
  try {return require('typescript');} catch {/* Fall back to global installation. */}
  const candidates=[
    ...(process.env.NODE_PATH??'').split(path.delimiter).filter(Boolean),
    path.resolve(path.dirname(process.execPath),'../lib/node_modules'),
  ];
  for(const dir of new Set(candidates)) {
    try {return require(path.join(dir,'typescript'));} catch {/* Try another global location. */}
  }
  // Unusual Node installations may have npm's global prefix elsewhere.
  try {
    const globalRoot=execFileSync('npm',['root','-g'],{
      encoding:'utf8',stdio:['ignore','pipe','ignore']
    }).trim();
    return require(path.join(globalRoot,'typescript'));
  } catch {/* Give a useful installation message instead. */}
  throw new Error('TypeScript compiler not found. Run npm install in the source directory, then retry.');
}
