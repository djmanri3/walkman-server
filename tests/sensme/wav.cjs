module.exports = function wav(frequency, amplitude) {
  const size = 24000
  const bytes = Buffer.alloc(44 + size)
  bytes.write('RIFF')
  bytes.writeUInt32LE(size + 36, 4)
  bytes.write('WAVEfmt ', 8)
  for (const [offset, value] of [[16, 16], [20, 1], [22, 1], [24, 12000], [28, 24000], [32, 2], [34, 16]]) {
    bytes.writeUInt16LE(value, offset)
  }
  bytes.write('data', 36)
  bytes.writeUInt32LE(size, 40)
  for (let i = 0; i < size / 2; i++) {
    bytes.writeInt16LE(Math.round(amplitude * Math.sin(i * 2 * Math.PI * frequency / 12000)), 44 + 2 * i)
  }
  return bytes
}
