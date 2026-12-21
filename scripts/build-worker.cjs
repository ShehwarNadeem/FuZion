// The classic worker uses the same dependency and envelope reader as chat.
const fs = require('node:fs')
const ts = require('typescript')
const nacl = fs.readFileSync(
  require.resolve('tweetnacl/nacl-fast.min.js'),
  'utf8',
)
const code = ts.transpileModule(fs.readFileSync('lib/envelope.ts', 'utf8'), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
    esModuleInterop: true,
  },
}).outputText
fs.writeFileSync(
  'public/sw-envelope.js',
  `// Generated from tweetnacl (public domain) and lib/envelope.ts.
${nacl}
;(function(exports, require){
${code}
self.openEnvelope = (secret, packet) => exports.unseal(self.nacl.box.keyPair.fromSecretKey(secret), packet)
})({}, () => self.nacl)
`,
)
