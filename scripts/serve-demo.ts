// Serves the web build in dist/ for the demo script, answering every unknown path with the app so /demo/parth loads it.
// bun scripts/serve-demo.ts [port]
const root = `${import.meta.dir}/../dist`;
const server = Bun.serve({
  port: Number(process.argv[2] ?? 8090),
  async fetch(request) {
    const file = Bun.file(root + decodeURIComponent(new URL(request.url).pathname));
    return new Response(await file.exists() && file.size ? file : Bun.file(`${root}/index.html`));
  },
});
console.log(`Stan Connect demo on http://localhost:${server.port}`);
