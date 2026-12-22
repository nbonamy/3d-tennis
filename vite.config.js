import { localRooms } from './scripts/local-rooms.js'

const groups = [
  { name: 'three-core', test: /\/three\/build\/three\.core\.js$/ },
  { name: 'three-webgl', test: /\/three\/build\/three\.module\.js$/ },
  { name: 'engine', test: /\/3d\/engine\// },
]

export default {
  base: './',
  plugins: [localRooms()],
  resolve: { dedupe: ['three'] },
  build: { rolldownOptions: { output: { codeSplitting: { groups } } } },
}
