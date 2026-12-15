import { createStage } from './stage3d.js'

let stage
self.onmessage = ({data}) => {
  if (data.surface) {
    stage = createStage(data.surface, data.ticks)
    if (!stage) throw new Error('Worker WebGL unavailable')
    self.postMessage('ready')
    return
  }
  if (data.size) stage.resize(data.size)
  stage.draw(...data.pose)
  self.postMessage('drawn')
}
