import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

// Produce the same single-file module in dev and static builds. It is downloaded
// lazily as text, so opening the assistant never loads a second chess engine.
export function strategyRuntime() {
  const id = 'virtual:strategy-runtime';
  return {
    name: 'strategy-runtime',
    resolveId(source) { if (source === id) return '\0' + id; },
    async load(source) {
      if (source !== '\0' + id) return;
      const entry = fileURLToPath(new URL('../src/strategy-runtime.ts', import.meta.url));
      const result = await build({
        configFile: false, logLevel: 'error',
        build: { lib: { entry, formats: ['es'] }, target: 'es2022', write: false, minify: false },
      });
      const { output } = Array.isArray(result) ? result[0] : result;
      const [chunk] = output;
      if (output.length !== 1 || chunk.type !== 'chunk' || chunk.imports.length) throw new Error('模拟器需要独立打包。');
      for (const file of chunk.moduleIds) if (!file.startsWith('\0')) this.addWatchFile(file.split('?')[0]);
      const license = readFileSync(new URL('../node_modules/chess.js/LICENSE', import.meta.url), 'utf8');
      return 'export default ' + JSON.stringify('/* chess.js\n' + license + '\n*/\n' + chunk.code) + ';';
    },
  };
}
