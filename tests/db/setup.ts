import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TestProject } from 'vitest/node'
import { build } from './harness'

// Postgres is initialised and migrated once; every test file loads its own copy of the result.
export default async function setup(project: TestProject) {
  const dir = await mkdtemp(join(tmpdir(), 'blob-db-'))
  const pg = await build()
  const image = join(dir, 'migrated.tar')
  await writeFile(image, Buffer.from(await (await pg.dumpDataDir('none')).arrayBuffer()))
  await pg.close()
  project.provide('dbImage', image)
  return () => rm(dir, { recursive: true, force: true })
}

declare module 'vitest' {
  export interface ProvidedContext {
    dbImage: string
  }
}
