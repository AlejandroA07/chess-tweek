// Regenerates frontend/src/shared/api/apiTypes.ts from the backend's response records. Maven's
// typescript-generator writes target/api-types/apiTypes.ts while compiling, and ApiTypesTest fails
// the backend build while the committed copy differs from it.
import { copyFileSync } from 'node:fs'
import path from 'node:path'
import { javaHome, report, root } from './run.mjs'

await report(async run => {
  await run('generate', './mvnw', ['-q', 'process-classes'], {
    env: { JAVA_HOME: javaHome, PATH: path.join(javaHome, 'bin') + ':' + process.env.PATH },
  })
  copyFileSync(
    path.join(root, 'target/api-types/apiTypes.ts'),
    path.join(root, 'frontend/src/shared/api/apiTypes.ts'),
  )
  return 'API types written to frontend/src/shared/api/apiTypes.ts.'
})
