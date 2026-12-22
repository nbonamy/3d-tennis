import { readFile } from 'node:fs/promises'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createAthlete } from '../src/athlete.js'

export async function makeAthlete() {
  const bytes = await readFile(new URL('../src/athlete.glb', import.meta.url))
  const { scene } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
  return createAthlete(scene)
}
