/* 测试用打包脚本：把 .vue 组件导入替换为空桩，仅运行纯逻辑。
   用法：node scripts/build-test.mjs [入口文件] [输出文件] */
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entry = process.argv[2] ?? "scripts/locker.test.ts";
const outfile = process.argv[3] ?? "/tmp/locker-test.mjs";

await build({
  entryPoints: [path.join(root, entry)],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile,
  alias: { "@": path.join(root, "src") },
  plugins: [{
    name: "stub-vue",
    setup(bundler) {
      bundler.onResolve({ filter: /\.vue$/ }, (args) => ({
        path: path.resolve(args.resolveDir, args.path),
        namespace: "vue-stub"
      }));
      bundler.onLoad({ filter: /.*/, namespace: "vue-stub" }, () => ({
        contents: "export default {};",
        loader: "js"
      }));
    }
  }],
  logLevel: "info"
});
