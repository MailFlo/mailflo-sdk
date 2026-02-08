import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
  },
  format: ['cjs', 'esm'],
  dts: true,
  sourcemap: true,
  clean: true,
  splitting: false,
  treeshake: true,
  minify: false,
  esbuildOptions(options) {
    options.banner = {
      js: '/* @mailflodev/sdk - https://mailflo.dev */',
    };
  },
});
