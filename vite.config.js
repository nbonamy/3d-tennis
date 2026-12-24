import { localRooms } from './scripts/local-rooms.js'

const groups = [
  { name: 'three-core', test: /\/three\/build\/three\.core\.js$/ },
  { name: 'three-webgl', test: /\/three\/build\/three\.module\.js$/ },
  { name: 'engine', test: /\/3d\/engine\// },
]

export default {
  base: './',
  plugins: [localRooms()],
  server: { proxy: { '/api/analytics': 'http://127.0.0.1:8787' } },
  resolve: { dedupe: ['three'] },
  build: { rolldownOptions: { output: { codeSplitting: { groups } } } },
}
