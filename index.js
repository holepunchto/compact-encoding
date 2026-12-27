const b4a = require('b4a')

const { BE } = require('./endian')

// Zig-zag doubles the magnitude of a value before it is written as a uint, so
// an int only reaches half as far as a uint of the same width does.
const MAX_SAFE_INT = 2 ** 52 - 1
const MIN_SAFE_INT = -(2 ** 52)

exports.state = function (start = 0, end = 0, buffer = null) {
  return { start, end, buffer }
}

const raw = (exports.raw = require('./raw'))

// The bytes are written out rather than going through the helpers used by the
// fixed width codecs. No codec is found at more call sites, and every helper it
// inlines counts against the inlining budget of the caller.
const uint = (exports.uint = {
  preencode(state, n) {
    state.end += n <= 0xfc ? 1 : n <= 0xffff ? 3 : n <= 0xffffffff ? 5 : 9
  },
  encode(state, n) {
    validateUint(n, 'biguint')

    const buffer = state.buffer
    const start = state.start

    if (n <= 0xfc) {
      buffer[start] = n
      state.start = start + 1
    } else if (n <= 0xffff) {
      buffer[start] = 0xfd
      buffer[start + 1] = n
      buffer[start + 2] = n >>> 8
      state.start = start + 3
    } else if (n <= 0xffffffff) {
      buffer[start] = 0xfe
      buffer[start + 1] = n
      buffer[start + 2] = n >>> 8
      buffer[start + 3] = n >>> 16
      buffer[start + 4] = n >>> 24
      state.start = start + 5
    } else {
      const r = Math.floor(n / 0x100000000)
      buffer[start] = 0xff
      buffer[start + 1] = n
      buffer[start + 2] = n >>> 8
      buffer[start + 3] = n >>> 16
      buffer[start + 4] = n >>> 24
      buffer[start + 5] = r
      buffer[start + 6] = r >>> 8
      buffer[start + 7] = r >>> 16
      buffer[start + 8] = r >>> 24
      state.start = start + 9
    }
  },
  decode(state) {
    const buffer = state.buffer
    const start = state.start
    const end = state.end

    if (start >= end) throw new Error('Out of bounds')

    const a = buffer[start]

    if (a <= 0xfc) {
      state.start = start + 1
      return a
    }

    if (a === 0xfd) {
      if (end - start < 3) throw new Error('Out of bounds')
      state.start = start + 3
      return buffer[start + 1] + buffer[start + 2] * 0x100
    }

    if (a === 0xfe) {
      if (end - start < 5) throw new Error('Out of bounds')
      state.start = start + 5
      return (
        buffer[start + 1] +
        buffer[start + 2] * 0x100 +
        buffer[start + 3] * 0x10000 +
        buffer[start + 4] * 0x1000000
      )
    }

    if (end - start < 9) throw new Error('Out of bounds')
    state.start = start + 9
    return validateSafeUint(
      buffer[start + 1] +
        buffer[start + 2] * 0x100 +
        buffer[start + 3] * 0x10000 +
        buffer[start + 4] * 0x1000000 +
        (buffer[start + 5] +
          buffer[start + 6] * 0x100 +
          buffer[start + 7] * 0x10000 +
          buffer[start + 8] * 0x1000000) *
          0x100000000,
      'biguint'
    )
  }
})

const uint8 = (exports.uint8 = {
  preencode(state, n) {
    state.end += 1
  },
  encode(state, n) {
    validateWidth(n, 0xff)
    state.buffer[state.start++] = n
  },
  decode(state) {
    if (state.start >= state.end) throw new Error('Out of bounds')
    return state.buffer[state.start++]
  }
})

const uint16 = (exports.uint16 = {
  preencode(state, n) {
    state.end += 2
  },
  encode(state, n) {
    validateWidth(n, 0xffff)
    write16(state.buffer, state.start, n)
    state.start += 2
  },
  decode(state) {
    const start = state.start
    if (state.end - start < 2) throw new Error('Out of bounds')
    state.start = start + 2
    return read16(state.buffer, start)
  }
})

const uint16be = (exports.uint16be = {
  preencode(state, n) {
    state.end += 2
  },
  encode(state, n) {
    validateWidth(n, 0xffff)
    write16be(state.buffer, state.start, n)
    state.start += 2
  },
  decode(state) {
    const start = state.start
    if (state.end - start < 2) throw new Error('Out of bounds')
    state.start = start + 2
    return read16be(state.buffer, start)
  }
})

const uint24 = (exports.uint24 = {
  preencode(state, n) {
    state.end += 3
  },
  encode(state, n) {
    validateWidth(n, 0xffffff)
    write24(state.buffer, state.start, n)
    state.start += 3
  },
  decode(state) {
    const start = state.start
    if (state.end - start < 3) throw new Error('Out of bounds')
    state.start = start + 3
    return read24(state.buffer, start)
  }
})

const uint32 = (exports.uint32 = {
  preencode(state, n) {
    state.end += 4
  },
  encode(state, n) {
    validateWidth(n, 0xffffffff)
    write32(state.buffer, state.start, n)
    state.start += 4
  },
  decode(state) {
    const start = state.start
    if (state.end - start < 4) throw new Error('Out of bounds')
    state.start = start + 4
    return read32(state.buffer, start)
  }
})

const uint32be = (exports.uint32be = {
  preencode(state, n) {
    state.end += 4
  },
  encode(state, n) {
    validateWidth(n, 0xffffffff)
    write32be(state.buffer, state.start, n)
    state.start += 4
  },
  decode(state) {
    const start = state.start
    if (state.end - start < 4) throw new Error('Out of bounds')
    state.start = start + 4
    return read32be(state.buffer, start)
  }
})

const uint40 = (exports.uint40 = {
  preencode(state, n) {
    state.end += 5
  },
  encode(state, n) {
    validateWidth(n, 0xffffffffff)
    const buffer = state.buffer
    const start = state.start
    buffer[start] = n
    write32(buffer, start + 1, Math.floor(n / 0x100))
    state.start = start + 5
  },
  decode(state) {
    const buffer = state.buffer
    const start = state.start
    if (state.end - start < 5) throw new Error('Out of bounds')
    state.start = start + 5
    return buffer[start] + read32(buffer, start + 1) * 0x100
  }
})

const uint48 = (exports.uint48 = {
  preencode(state, n) {
    state.end += 6
  },
  encode(state, n) {
    validateWidth(n, 0xffffffffffff)
    const buffer = state.buffer
    const start = state.start
    write16(buffer, start, n)
    write32(buffer, start + 2, Math.floor(n / 0x10000))
    state.start = start + 6
  },
  decode(state) {
    const buffer = state.buffer
    const start = state.start
    if (state.end - start < 6) throw new Error('Out of bounds')
    state.start = start + 6
    return read16(buffer, start) + read32(buffer, start + 2) * 0x10000
  }
})

const uint56 = (exports.uint56 = {
  preencode(state, n) {
    state.end += 7
  },
  encode(state, n) {
    validateUint(n)
    const buffer = state.buffer
    const start = state.start
    write24(buffer, start, n)
    write32(buffer, start + 3, Math.floor(n / 0x1000000))
    state.start = start + 7
  },
  decode(state) {
    return validateSafeUint(decodeUint56(state))
  }
})

const uint64 = (exports.uint64 = {
  preencode(state, n) {
    state.end += 8
  },
  encode(state, n) {
    validateUint(n, 'biguint64')
    const buffer = state.buffer
    const start = state.start
    write32(buffer, start, n)
    write32(buffer, start + 4, Math.floor(n / 0x100000000))
    state.start = start + 8
  },
  decode(state) {
    return validateSafeUint(decodeUint64(state), 'biguint64')
  }
})

const uint64be = (exports.uint64be = {
  preencode(state, n) {
    state.end += 8
  },
  encode(state, n) {
    validateUint(n)
    const buffer = state.buffer
    const start = state.start
    write32be(buffer, start, Math.floor(n / 0x100000000))
    write32be(buffer, start + 4, n)
    state.start = start + 8
  },
  decode(state) {
    return validateSafeUint(decodeUint64be(state))
  }
})

function write16(buffer, i, n) {
  buffer[i] = n
  buffer[i + 1] = n >>> 8
}

function write16be(buffer, i, n) {
  buffer[i] = n >>> 8
  buffer[i + 1] = n
}

function write24(buffer, i, n) {
  buffer[i] = n
  buffer[i + 1] = n >>> 8
  buffer[i + 2] = n >>> 16
}

function write32(buffer, i, n) {
  buffer[i] = n
  buffer[i + 1] = n >>> 8
  buffer[i + 2] = n >>> 16
  buffer[i + 3] = n >>> 24
}

function write32be(buffer, i, n) {
  buffer[i] = n >>> 24
  buffer[i + 1] = n >>> 16
  buffer[i + 2] = n >>> 8
  buffer[i + 3] = n
}

function read16(buffer, i) {
  return buffer[i] + buffer[i + 1] * 0x100
}

function read16be(buffer, i) {
  return buffer[i] * 0x100 + buffer[i + 1]
}

function read24(buffer, i) {
  return buffer[i] + buffer[i + 1] * 0x100 + buffer[i + 2] * 0x10000
}

function read32(buffer, i) {
  return buffer[i] + buffer[i + 1] * 0x100 + buffer[i + 2] * 0x10000 + buffer[i + 3] * 0x1000000
}

function read32be(buffer, i) {
  return buffer[i] * 0x1000000 + buffer[i + 1] * 0x10000 + buffer[i + 2] * 0x100 + buffer[i + 3]
}

function decodeUint64be(state) {
  const buffer = state.buffer
  const start = state.start
  if (state.end - start < 8) throw new Error('Out of bounds')
  state.start = start + 8
  return read32be(buffer, start) * 0x100000000 + read32be(buffer, start + 4)
}

function decodeUintbe(state) {
  const buffer = state.buffer
  const start = state.start
  const end = state.end

  if (start >= end) throw new Error('Out of bounds')

  const a = buffer[start]

  if (a <= 0xfc) {
    state.start = start + 1
    return a
  }

  if (a === 0xfd) {
    if (end - start < 3) throw new Error('Out of bounds')
    state.start = start + 3
    return read16be(buffer, start + 1)
  }

  if (a === 0xfe) {
    if (end - start < 5) throw new Error('Out of bounds')
    state.start = start + 5
    return read32be(buffer, start + 1)
  }

  if (end - start < 9) throw new Error('Out of bounds')
  state.start = start + 9
  return read32be(buffer, start + 1) * 0x100000000 + read32be(buffer, start + 5)
}

function decodeUint56(state) {
  const buffer = state.buffer
  const start = state.start
  if (state.end - start < 7) throw new Error('Out of bounds')
  state.start = start + 7
  return read24(buffer, start) + read32(buffer, start + 3) * 0x1000000
}

function decodeUint64(state) {
  const buffer = state.buffer
  const start = state.start
  if (state.end - start < 8) throw new Error('Out of bounds')
  state.start = start + 8
  return read32(buffer, start) + read32(buffer, start + 4) * 0x100000000
}

const uintbe = (exports.uintbe = {
  preencode(state, n) {
    state.end += n <= 0xfc ? 1 : n <= 0xffff ? 3 : n <= 0xffffffff ? 5 : 9
  },
  encode(state, n) {
    validateUint(n)

    const buffer = state.buffer
    const start = state.start

    if (n <= 0xfc) {
      buffer[start] = n
      state.start = start + 1
    } else if (n <= 0xffff) {
      buffer[start] = 0xfd
      write16be(buffer, start + 1, n)
      state.start = start + 3
    } else if (n <= 0xffffffff) {
      buffer[start] = 0xfe
      write32be(buffer, start + 1, n)
      state.start = start + 5
    } else {
      buffer[start] = 0xff
      write32be(buffer, start + 1, Math.floor(n / 0x100000000))
      write32be(buffer, start + 5, n)
      state.start = start + 9
    }
  },
  decode(state) {
    return validateSafeUint(decodeUintbe(state))
  }
})

// The zig-zag codecs are spelled out rather than built by a factory. Closures
// created from the same function share type feedback, so the call to the
// underlying codec would turn megamorphic and could no longer be inlined.
const int = (exports.int = {
  preencode(state, n) {
    uint.preencode(state, zigZagEncodeInt(n, 'bigint'))
  },
  encode(state, n) {
    uint.encode(state, zigZagEncodeInt(n, 'bigint'))
  },
  decode(state) {
    return zigZagDecodeInt(uint.decode(state))
  }
})

exports.intbe = {
  preencode(state, n) {
    uintbe.preencode(state, zigZagEncodeInt(n))
  },
  encode(state, n) {
    uintbe.encode(state, zigZagEncodeInt(n))
  },
  decode(state) {
    return zigZagDecodeInt(validateSafeInt(decodeUintbe(state)))
  }
}

exports.int8 = {
  preencode(state, n) {
    uint8.preencode(state, zigZagEncodeInt(n))
  },
  encode(state, n) {
    uint8.encode(state, zigZagEncodeInt(n))
  },
  decode(state) {
    return zigZagDecodeInt(uint8.decode(state))
  }
}

exports.int16 = {
  preencode(state, n) {
    uint16.preencode(state, zigZagEncodeInt(n))
  },
  encode(state, n) {
    uint16.encode(state, zigZagEncodeInt(n))
  },
  decode(state) {
    return zigZagDecodeInt(uint16.decode(state))
  }
}

exports.int16be = {
  preencode(state, n) {
    uint16be.preencode(state, zigZagEncodeInt(n))
  },
  encode(state, n) {
    uint16be.encode(state, zigZagEncodeInt(n))
  },
  decode(state) {
    return zigZagDecodeInt(uint16be.decode(state))
  }
}

exports.int24 = {
  preencode(state, n) {
    uint24.preencode(state, zigZagEncodeInt(n))
  },
  encode(state, n) {
    uint24.encode(state, zigZagEncodeInt(n))
  },
  decode(state) {
    return zigZagDecodeInt(uint24.decode(state))
  }
}

exports.int32 = {
  preencode(state, n) {
    uint32.preencode(state, zigZagEncodeInt(n))
  },
  encode(state, n) {
    uint32.encode(state, zigZagEncodeInt(n))
  },
  decode(state) {
    return zigZagDecodeInt(uint32.decode(state))
  }
}

exports.int32be = {
  preencode(state, n) {
    uint32be.preencode(state, zigZagEncodeInt(n))
  },
  encode(state, n) {
    uint32be.encode(state, zigZagEncodeInt(n))
  },
  decode(state) {
    return zigZagDecodeInt(uint32be.decode(state))
  }
}

exports.int40 = {
  preencode(state, n) {
    uint40.preencode(state, zigZagEncodeInt(n))
  },
  encode(state, n) {
    uint40.encode(state, zigZagEncodeInt(n))
  },
  decode(state) {
    return zigZagDecodeInt(uint40.decode(state))
  }
}

exports.int48 = {
  preencode(state, n) {
    uint48.preencode(state, zigZagEncodeInt(n))
  },
  encode(state, n) {
    uint48.encode(state, zigZagEncodeInt(n))
  },
  decode(state) {
    return zigZagDecodeInt(uint48.decode(state))
  }
}

exports.int56 = {
  preencode(state, n) {
    uint56.preencode(state, zigZagEncodeInt(n))
  },
  encode(state, n) {
    uint56.encode(state, zigZagEncodeInt(n))
  },
  decode(state) {
    return zigZagDecodeInt(validateSafeInt(decodeUint56(state)))
  }
}

exports.int64 = {
  preencode(state, n) {
    uint64.preencode(state, zigZagEncodeInt(n, 'bigint64'))
  },
  encode(state, n) {
    uint64.encode(state, zigZagEncodeInt(n, 'bigint64'))
  },
  decode(state) {
    return zigZagDecodeInt(validateSafeInt(decodeUint64(state), 'bigint64'))
  }
}

exports.int64be = {
  preencode(state, n) {
    uint64be.preencode(state, zigZagEncodeInt(n))
  },
  encode(state, n) {
    uint64be.encode(state, zigZagEncodeInt(n))
  },
  decode(state) {
    return zigZagDecodeInt(validateSafeInt(decodeUint64be(state)))
  }
}

// Values are converted through a scratch array and copied byte by byte, as
// constructing a DataView over the target costs more than the few reads or
// writes it would serve in a typical message.
const f32 = new Float32Array(1)
const f64 = new Float64Array(1)
const u64 = new BigUint64Array(1)

const f32Bytes = new Uint8Array(f32.buffer)
const f64Bytes = new Uint8Array(f64.buffer)
const u64Bytes = new Uint8Array(u64.buffer)

function writeBigUint64(buffer, i, n) {
  u64[0] = n
  if (BE) u64Bytes.reverse()
  buffer[i] = u64Bytes[0]
  buffer[i + 1] = u64Bytes[1]
  buffer[i + 2] = u64Bytes[2]
  buffer[i + 3] = u64Bytes[3]
  buffer[i + 4] = u64Bytes[4]
  buffer[i + 5] = u64Bytes[5]
  buffer[i + 6] = u64Bytes[6]
  buffer[i + 7] = u64Bytes[7]
}

function readBigUint64(buffer, i) {
  u64Bytes[0] = buffer[i]
  u64Bytes[1] = buffer[i + 1]
  u64Bytes[2] = buffer[i + 2]
  u64Bytes[3] = buffer[i + 3]
  u64Bytes[4] = buffer[i + 4]
  u64Bytes[5] = buffer[i + 5]
  u64Bytes[6] = buffer[i + 6]
  u64Bytes[7] = buffer[i + 7]
  if (BE) u64Bytes.reverse()
  return u64[0]
}

const biguint64 = (exports.biguint64 = {
  preencode(state, n) {
    state.end += 8
  },
  encode(state, n) {
    validateBigWidth(n, 0xffffffffffffffffn)
    writeBigUint64(state.buffer, state.start, n)
    state.start += 8
  },
  decode(state) {
    const start = state.start
    if (state.end - start < 8) throw new Error('Out of bounds')
    state.start = start + 8
    return readBigUint64(state.buffer, start)
  }
})

exports.bigint64 = {
  preencode(state, n) {
    biguint64.preencode(state, zigZagEncodeBigInt(n))
  },
  encode(state, n) {
    biguint64.encode(state, zigZagEncodeBigInt(n))
  },
  decode(state) {
    return zigZagDecodeBigInt(biguint64.decode(state))
  }
}

const biguint = (exports.biguint = {
  preencode(state, n) {
    let len = 0
    for (let m = validateBigUint(n); m; m = m >> 64n) len++
    uint.preencode(state, len)
    state.end += 8 * len
  },
  encode(state, n) {
    let len = 0
    for (let m = validateBigUint(n); m; m = m >> 64n) len++
    uint.encode(state, len)
    for (let m = n, i = state.start; m; m = m >> 64n, i += 8) {
      writeBigUint64(state.buffer, i, m)
    }
    state.start += 8 * len
  },
  decode(state) {
    const len = uint.decode(state)
    if (state.end - state.start < 8 * len) throw new Error('Out of bounds')
    let n = 0n
    for (let i = len - 1; i >= 0; i--) {
      n = (n << 64n) + readBigUint64(state.buffer, state.start + i * 8)
    }
    state.start += 8 * len
    return n
  }
})

exports.bigint = {
  preencode(state, n) {
    biguint.preencode(state, zigZagEncodeBigInt(n))
  },
  encode(state, n) {
    biguint.encode(state, zigZagEncodeBigInt(n))
  },
  decode(state) {
    return zigZagDecodeBigInt(biguint.decode(state))
  }
}

exports.lexint = require('./lexint')

exports.float32 = {
  preencode(state, n) {
    state.end += 4
  },
  encode(state, n) {
    validateFloat(n)
    const buffer = state.buffer
    const start = state.start
    f32[0] = n
    if (BE) f32Bytes.reverse()
    buffer[start] = f32Bytes[0]
    buffer[start + 1] = f32Bytes[1]
    buffer[start + 2] = f32Bytes[2]
    buffer[start + 3] = f32Bytes[3]
    state.start = start + 4
  },
  decode(state) {
    const buffer = state.buffer
    const start = state.start
    if (state.end - start < 4) throw new Error('Out of bounds')
    f32Bytes[0] = buffer[start]
    f32Bytes[1] = buffer[start + 1]
    f32Bytes[2] = buffer[start + 2]
    f32Bytes[3] = buffer[start + 3]
    if (BE) f32Bytes.reverse()
    state.start = start + 4
    return f32[0]
  }
}

exports.float64 = {
  preencode(state, n) {
    state.end += 8
  },
  encode(state, n) {
    validateFloat(n)
    const buffer = state.buffer
    const start = state.start
    f64[0] = n
    if (BE) f64Bytes.reverse()
    buffer[start] = f64Bytes[0]
    buffer[start + 1] = f64Bytes[1]
    buffer[start + 2] = f64Bytes[2]
    buffer[start + 3] = f64Bytes[3]
    buffer[start + 4] = f64Bytes[4]
    buffer[start + 5] = f64Bytes[5]
    buffer[start + 6] = f64Bytes[6]
    buffer[start + 7] = f64Bytes[7]
    state.start = start + 8
  },
  decode(state) {
    const buffer = state.buffer
    const start = state.start
    if (state.end - start < 8) throw new Error('Out of bounds')
    f64Bytes[0] = buffer[start]
    f64Bytes[1] = buffer[start + 1]
    f64Bytes[2] = buffer[start + 2]
    f64Bytes[3] = buffer[start + 3]
    f64Bytes[4] = buffer[start + 4]
    f64Bytes[5] = buffer[start + 5]
    f64Bytes[6] = buffer[start + 6]
    f64Bytes[7] = buffer[start + 7]
    if (BE) f64Bytes.reverse()
    state.start = start + 8
    return f64[0]
  }
}

const buffer = (exports.buffer = {
  preencode(state, b) {
    uint8array.preencode(state, b)
  },
  encode(state, b) {
    uint8array.encode(state, b)
  },
  decode(state) {
    const len = uint.decode(state)
    if (state.end - state.start < len) throw new Error('Out of bounds')
    return state.buffer.subarray(state.start, (state.start += len))
  }
})

exports.optionalBuffer = {
  preencode(state, b) {
    if (b) uint8array.preencode(state, b)
    else state.end++
  },
  encode(state, b) {
    if (b) uint8array.encode(state, b)
    else state.buffer[state.start++] = 0
  },
  decode(state) {
    const len = uint.decode(state)
    if (len === 0) return null
    if (state.end - state.start < len) throw new Error('Out of bounds')
    return state.buffer.subarray(state.start, (state.start += len))
  }
}

exports.binary = {
  ...buffer,
  preencode(state, b) {
    if (typeof b === 'string') utf8.preencode(state, b)
    else buffer.preencode(state, b)
  },
  encode(state, b) {
    if (typeof b === 'string') utf8.encode(state, b)
    else buffer.encode(state, b)
  }
}

exports.arraybuffer = {
  preencode(state, b) {
    uint.preencode(state, b.byteLength)
    state.end += b.byteLength
  },
  encode(state, b) {
    uint.encode(state, b.byteLength)

    state.buffer.set(new Uint8Array(b), state.start)
    state.start += b.byteLength
  },
  decode(state) {
    const len = uint.decode(state)
    const start = state.start
    if (state.end - start < len) throw new Error('Out of bounds')
    state.start = start + len
    return new Uint8Array(state.buffer.subarray(start, start + len)).buffer
  }
}

exports.bitarray = {
  preencode(state, m) {
    uint.preencode(state, m.length)
    state.end += Math.ceil(m.length / 8)
  },
  encode(state, m) {
    uint.encode(state, m.length)
    for (let i = 0; i < m.length; i += 8) {
      let byte = 0
      for (let j = 0; j < 8 && i + j < m.length; j++) {
        if (m[i + j]) byte |= 1 << j
      }
      state.buffer[state.start++] = byte
    }
  },
  decode(state) {
    const n = uint.decode(state)
    if (state.end - state.start < Math.ceil(n / 8)) throw new Error('Out of bounds')
    const m = new Array(n)
    for (let i = 0; i < n; i += 8) {
      const byte = state.buffer[state.start++]
      for (let j = 0; j < 8 && i + j < n; j++) {
        m[i + j] = (byte & (1 << j)) !== 0
      }
    }
    return m
  }
}

function typedarray(TypedArray, swap) {
  const n = TypedArray.BYTES_PER_ELEMENT

  return {
    preencode(state, b) {
      uint.preencode(state, b.length)
      state.end += b.byteLength
    },
    encode(state, b) {
      uint.encode(state, b.length)

      const view =
        b instanceof Uint8Array ? b : new Uint8Array(b.buffer, b.byteOffset, b.byteLength)

      if (BE && swap) swap(view)

      state.buffer.set(view, state.start)
      state.start += b.byteLength
    },
    decode(state) {
      const len = uint.decode(state)
      const byteLength = len * n
      const start = state.start
      if (state.end - start < byteLength) throw new Error('Out of bounds')
      state.start = start + byteLength

      let buffer = state.buffer.buffer
      let byteOffset = state.buffer.byteOffset + start

      if (byteOffset % n !== 0) {
        buffer = new Uint8Array(state.buffer.subarray(start, start + byteLength)).buffer
        byteOffset = 0
      }

      if (BE && swap) swap(new Uint8Array(buffer, byteOffset, byteLength))

      return new TypedArray(buffer, byteOffset, len)
    }
  }
}

const uint8array = (exports.uint8array = typedarray(Uint8Array))
exports.uint16array = typedarray(Uint16Array, b4a.swap16)
exports.uint32array = typedarray(Uint32Array, b4a.swap32)

exports.int8array = typedarray(Int8Array)
exports.int16array = typedarray(Int16Array, b4a.swap16)
exports.int32array = typedarray(Int32Array, b4a.swap32)

exports.biguint64array = typedarray(BigUint64Array, b4a.swap64)
exports.bigint64array = typedarray(BigInt64Array, b4a.swap64)

exports.float32array = typedarray(Float32Array, b4a.swap32)
exports.float64array = typedarray(Float64Array, b4a.swap64)

function string(encoding) {
  return {
    preencode(state, s) {
      const len = b4a.byteLength(s, encoding)
      uint.preencode(state, len)
      state.end += len
    },
    encode(state, s) {
      const len = b4a.byteLength(s, encoding)
      uint.encode(state, len)
      b4a.write(state.buffer, s, state.start, encoding)
      state.start += len
    },
    decode(state) {
      const len = uint.decode(state)
      if (state.end - state.start < len) throw new Error('Out of bounds')
      return b4a.toString(state.buffer, encoding, state.start, (state.start += len))
    },
    fixed(n) {
      return {
        preencode(state) {
          state.end += n
        },
        encode(state, s) {
          b4a.write(state.buffer, s, state.start, n, encoding)
          state.start += n
        },
        decode(state) {
          if (state.end - state.start < n) throw new Error('Out of bounds')
          return b4a.toString(state.buffer, encoding, state.start, (state.start += n))
        }
      }
    }
  }
}

// The native codec costs the same for a two character string as for a sixty
// character one, so below these lengths a hand-rolled ASCII loop wins.
const ASCII_ENCODE_MAX = 64
const ASCII_DECODE_MAX = 56

const fromCharCode = String.fromCharCode

// Returns -1 if the string is not ASCII, in which case its UTF-8 length has to
// be measured by the native codec.
function asciiLength(s) {
  const n = s.length

  if (n > ASCII_ENCODE_MAX) return -1

  for (let i = 0; i < n; i++) {
    if (s.charCodeAt(i) > 0x7f) return -1
  }

  return n
}

// Returns false, leaving the state untouched, if the string is not ASCII. The
// string is checked while being written, which saves a pass over it compared
// to measuring it first.
function asciiEncode(state, s) {
  const len = s.length

  if (len > ASCII_ENCODE_MAX) return false

  const start = state.start

  uint.encode(state, len)

  const buffer = state.buffer
  const offset = state.start

  for (let i = 0; i < len; i++) {
    const c = s.charCodeAt(i)

    if (c > 0x7f) {
      state.start = start
      return false
    }

    buffer[offset + i] = c
  }

  state.start = offset + len
  return true
}

// Returns null if the range is not ASCII, in which case it has to be decoded by
// the native codec. Eight code units per call amortises the call overhead of
// `String.fromCharCode` without growing the argument list unreasonably.
function asciiDecode(buffer, start, end) {
  let s = ''
  let i = start

  for (; i + 8 <= end; i += 8) {
    const c0 = buffer[i]
    const c1 = buffer[i + 1]
    const c2 = buffer[i + 2]
    const c3 = buffer[i + 3]
    const c4 = buffer[i + 4]
    const c5 = buffer[i + 5]
    const c6 = buffer[i + 6]
    const c7 = buffer[i + 7]

    if ((c0 | c1 | c2 | c3 | c4 | c5 | c6 | c7) > 0x7f) return null

    s += fromCharCode(c0, c1, c2, c3, c4, c5, c6, c7)
  }

  for (; i < end; i++) {
    const c = buffer[i]

    if (c > 0x7f) return null

    s += fromCharCode(c)
  }

  return s
}

const nativeUTF8 = string('utf-8')

const utf8 = {
  ...nativeUTF8,

  preencode(state, s) {
    const len = asciiLength(s)

    if (len === -1) return nativeUTF8.preencode(state, s)

    uint.preencode(state, len)
    state.end += len
  },
  encode(state, s) {
    if (!asciiEncode(state, s)) nativeUTF8.encode(state, s)
  },
  decode(state) {
    const len = uint.decode(state)
    if (state.end - state.start < len) throw new Error('Out of bounds')

    const buffer = state.buffer
    const start = state.start
    const end = (state.start += len)

    if (len <= ASCII_DECODE_MAX) {
      const s = asciiDecode(buffer, start, end)

      if (s !== null) return s
    }

    return b4a.toString(buffer, 'utf-8', start, end)
  }
}

exports.string = exports.utf8 = utf8
exports.ascii = string('ascii')
exports.hex = string('hex')
exports.base64 = string('base64')
exports.ucs2 = exports.utf16le = string('utf16le')

exports.bool = {
  preencode(state, b) {
    state.end++
  },
  encode(state, b) {
    state.buffer[state.start++] = b ? 1 : 0
  },
  decode(state) {
    if (state.start >= state.end) throw Error('Out of bounds')
    return state.buffer[state.start++] === 1
  }
}

const fixed = (exports.fixed = function fixed(n) {
  return {
    preencode(state, s) {
      if (s.byteLength !== n) throw new Error('Incorrect buffer size')
      state.end += n
    },
    encode(state, s) {
      state.buffer.set(s, state.start)
      state.start += n
    },
    decode(state) {
      if (state.end - state.start < n) throw new Error('Out of bounds')
      return state.buffer.subarray(state.start, (state.start += n))
    }
  }
})

exports.fixed8 = fixed(8)
exports.fixed16 = fixed(16)
exports.fixed24 = fixed(24)
exports.fixed32 = fixed(32)
exports.fixed48 = fixed(48)
exports.fixed64 = fixed(64)

exports.array = function array(enc) {
  return {
    preencode(state, list) {
      uint.preencode(state, list.length)
      for (let i = 0; i < list.length; i++) enc.preencode(state, list[i])
    },
    encode(state, list) {
      uint.encode(state, list.length)
      for (let i = 0; i < list.length; i++) enc.encode(state, list[i])
    },
    decode(state) {
      const len = uint.decode(state)
      if (len > 0x100000) throw new Error('Array is too big')
      if (len <= 2048) {
        const arr = new Array(len)
        for (let i = 0; i < len; i++) arr[i] = enc.decode(state)
        return arr
      }
      // do not trust a big len for allocation, the buffer might not back it
      const arr = []
      for (let i = 0; i < len; i++) arr.push(enc.decode(state))
      return arr
    }
  }
}

exports.frame = function frame(enc) {
  const dummy = exports.state()

  return {
    preencode(state, m) {
      const end = state.end
      enc.preencode(state, m)
      uint.preencode(state, state.end - end)
    },
    encode(state, m) {
      dummy.end = 0
      enc.preencode(dummy, m)
      uint.encode(state, dummy.end)
      enc.encode(state, m)
    },
    decode(state) {
      const end = state.end
      const len = uint.decode(state)
      if (state.start + len > end) throw new Error('Out of bounds')
      state.end = state.start + len
      const m = enc.decode(state)
      state.start = state.end
      state.end = end
      return m
    }
  }
}

exports.date = {
  preencode(state, d) {
    int.preencode(state, d.getTime())
  },
  encode(state, d) {
    int.encode(state, d.getTime())
  },
  decode(state, d) {
    return new Date(int.decode(state))
  }
}

exports.json = {
  preencode(state, v) {
    utf8.preencode(state, JSON.stringify(v))
  },
  encode(state, v) {
    utf8.encode(state, JSON.stringify(v))
  },
  decode(state) {
    return JSON.parse(utf8.decode(state))
  }
}

exports.ndjson = {
  preencode(state, v) {
    utf8.preencode(state, JSON.stringify(v) + '\n')
  },
  encode(state, v) {
    utf8.encode(state, JSON.stringify(v) + '\n')
  },
  decode(state) {
    return JSON.parse(utf8.decode(state))
  }
}

// simple helper for when you want to just express nothing
exports.none = {
  preencode(state, n) {
    // do nothing
  },
  encode(state, n) {
    // do nothing
  },
  decode(state) {
    return null
  }
}

// "any" encoders here for helping just structure any object without schematising it

const anyArray = {
  preencode(state, arr) {
    uint.preencode(state, arr.length)
    for (let i = 0; i < arr.length; i++) {
      any.preencode(state, arr[i])
    }
  },
  encode(state, arr) {
    uint.encode(state, arr.length)
    for (let i = 0; i < arr.length; i++) {
      any.encode(state, arr[i])
    }
  },
  decode(state) {
    const arr = []
    let len = uint.decode(state)
    while (len-- > 0) {
      arr.push(any.decode(state))
    }
    return arr
  }
}

const anyObject = {
  preencode(state, o) {
    const keys = Object.keys(o)
    uint.preencode(state, keys.length)
    for (const key of keys) {
      utf8.preencode(state, key)
      any.preencode(state, o[key])
    }
  },
  encode(state, o) {
    const keys = Object.keys(o)
    uint.encode(state, keys.length)
    for (const key of keys) {
      utf8.encode(state, key)
      any.encode(state, o[key])
    }
  },
  decode(state) {
    let len = uint.decode(state)
    const o = {}
    while (len-- > 0) {
      const key = utf8.decode(state)
      setOwn(o, key, any.decode(state))
    }
    return o
  }
}

const anyTypes = [
  exports.none,
  exports.bool,
  exports.string,
  exports.buffer,
  exports.uint,
  exports.int,
  exports.float64,
  anyArray,
  anyObject,
  exports.date
]

const any = (exports.any = {
  preencode(state, o) {
    const t = getType(o)
    uint.preencode(state, t)
    anyTypes[t].preencode(state, o)
  },
  encode(state, o) {
    const t = getType(o)
    uint.encode(state, t)
    anyTypes[t].encode(state, o)
  },
  decode(state) {
    const t = uint.decode(state)
    if (t >= anyTypes.length) throw new Error('Unknown type: ' + t)
    return anyTypes[t].decode(state)
  }
})

const port = (exports.port = uint16)

const address = (host, family) => {
  return {
    preencode(state, m) {
      host.preencode(state, m.host)
      port.preencode(state, m.port)
    },
    encode(state, m) {
      host.encode(state, m.host)
      port.encode(state, m.port)
    },
    decode(state) {
      return {
        host: host.decode(state),
        family,
        port: port.decode(state)
      }
    }
  }
}

const ipv4 = (exports.ipv4 = {
  preencode(state) {
    state.end += 4
  },
  encode(state, string) {
    const start = state.start
    const end = start + 4

    let i = 0
    let c

    while (i < string.length) {
      let n = 0
      let digits = 0

      while (i < string.length && (c = string.charCodeAt(i++)) !== /* . */ 0x2e) {
        if (c < 0x30 || c > 0x39) throw invalidCharacter('ipv4')
        n = n * 10 + (c - /* 0 */ 0x30)
        digits++
      }

      if (digits === 0) throw invalidAddress('ipv4')
      if (n > 0xff) throw outsideWidth(0xff)
      if (state.start === end) throw wrongPartCount('ipv4', 4)
      state.buffer[state.start++] = n
    }

    if (c === /* . */ 0x2e) throw invalidAddress('ipv4')
    if (state.start !== end) throw wrongPartCount('ipv4', 4)
  },
  decode(state) {
    if (state.end - state.start < 4) throw new Error('Out of bounds')
    return (
      state.buffer[state.start++] +
      '.' +
      state.buffer[state.start++] +
      '.' +
      state.buffer[state.start++] +
      '.' +
      state.buffer[state.start++]
    )
  }
})

exports.ipv4Address = address(ipv4, 4)

const ipv6 = (exports.ipv6 = {
  preencode(state) {
    state.end += 16
  },
  encode(state, string) {
    const start = state.start
    const end = start + 16

    let i = 0
    let c
    let split = null

    if (string.charCodeAt(0) === /* : */ 0x3a && string.charCodeAt(1) === /* : */ 0x3a) {
      i = 2
      split = state.start
    }

    while (i < string.length) {
      const groupStart = i
      let n = 0
      let digits = 0

      while (
        i < string.length &&
        (c = string.charCodeAt(i++)) !== /* : */ 0x3a &&
        c !== /* . */ 0x2e
      ) {
        if (c >= 0x30 && c <= 0x39) n = n * 0x10 + (c - /* 0 */ 0x30)
        else if (c >= 0x41 && c <= 0x46) n = n * 0x10 + (c - /* A */ 0x41 + 10)
        else if (c >= 0x61 && c <= 0x66) n = n * 0x10 + (c - /* a */ 0x61 + 10)
        else throw invalidCharacter('ipv6')
        digits++
      }

      if (c === /* . */ 0x2e) {
        if (end - state.start < 4) throw wrongPartCount('ipv6', 8)
        ipv4.encode(state, string.slice(groupStart))
        break
      }

      if (digits === 0) throw invalidAddress('ipv6')
      if (n > 0xffff) throw outsideWidth(0xffff)
      if (digits > 4) throw invalidAddress('ipv6')
      if (state.start === end) throw wrongPartCount('ipv6', 8)
      state.buffer[state.start++] = n >>> 8
      state.buffer[state.start++] = n

      if (i < string.length && string.charCodeAt(i) === /* : */ 0x3a) {
        if (split !== null) throw invalidAddress('ipv6')
        i++
        split = state.start
      }
    }

    if (c === /* : */ 0x3a && split !== state.start) throw invalidAddress('ipv6')
    if (split === null && state.start !== end) throw wrongPartCount('ipv6', 8)
    if (split !== null && state.start === end) throw wrongPartCount('ipv6', 8)

    if (split !== null) {
      const offset = end - state.start
      state.buffer.copyWithin(split + offset, split).fill(0, split, split + offset)
    }

    state.start = end
  },
  decode(state) {
    if (state.end - state.start < 16) throw new Error('Out of bounds')
    return (
      (state.buffer[state.start++] * 256 + state.buffer[state.start++]).toString(16) +
      ':' +
      (state.buffer[state.start++] * 256 + state.buffer[state.start++]).toString(16) +
      ':' +
      (state.buffer[state.start++] * 256 + state.buffer[state.start++]).toString(16) +
      ':' +
      (state.buffer[state.start++] * 256 + state.buffer[state.start++]).toString(16) +
      ':' +
      (state.buffer[state.start++] * 256 + state.buffer[state.start++]).toString(16) +
      ':' +
      (state.buffer[state.start++] * 256 + state.buffer[state.start++]).toString(16) +
      ':' +
      (state.buffer[state.start++] * 256 + state.buffer[state.start++]).toString(16) +
      ':' +
      (state.buffer[state.start++] * 256 + state.buffer[state.start++]).toString(16)
    )
  }
})

exports.ipv6Address = address(ipv6, 6)

const ip = (exports.ip = {
  preencode(state, string) {
    const family = string.includes(':') ? 6 : 4
    uint8.preencode(state, family)
    if (family === 4) ipv4.preencode(state)
    else ipv6.preencode(state)
  },
  encode(state, string) {
    const family = string.includes(':') ? 6 : 4
    uint8.encode(state, family)
    if (family === 4) ipv4.encode(state, string)
    else ipv6.encode(state, string)
  },
  decode(state) {
    const family = uint8.decode(state)
    if (family === 4) return ipv4.decode(state)
    else return ipv6.decode(state)
  }
})

exports.ipAddress = {
  preencode(state, m) {
    ip.preencode(state, m.host)
    port.preencode(state, m.port)
  },
  encode(state, m) {
    ip.encode(state, m.host)
    port.encode(state, m.port)
  },
  decode(state) {
    const family = uint8.decode(state)
    return {
      host: family === 4 ? ipv4.decode(state) : ipv6.decode(state),
      family,
      port: port.decode(state)
    }
  }
}

const record = (exports.record = function (keyEncoding, valueEncoding) {
  return {
    preencode(state, v) {
      const keys = Object.keys(v)
      uint.preencode(state, keys.length)
      for (const k of keys) {
        keyEncoding.preencode(state, k)
        valueEncoding.preencode(state, v[k])
      }
    },
    encode(state, v) {
      const keys = Object.keys(v)
      uint.encode(state, keys.length)
      for (const k of keys) {
        keyEncoding.encode(state, k)
        valueEncoding.encode(state, v[k])
      }
    },
    decode(state) {
      const out = {}
      const keys = uint.decode(state)
      for (let i = 0; i < keys; i++) {
        setOwn(out, keyEncoding.decode(state), valueEncoding.decode(state))
      }
      return out
    }
  }
})

const orderedRecord = (exports.orderedRecord = function (keyEncoding, valueEncoding) {
  return {
    preencode(state, v) {
      const keys = sortedKeys(v)
      uint.preencode(state, keys.length)
      for (const k of keys) {
        keyEncoding.preencode(state, k)
        valueEncoding.preencode(state, v[k])
      }
    },
    encode(state, v) {
      const keys = sortedKeys(v)
      uint.encode(state, keys.length)
      for (const k of keys) {
        keyEncoding.encode(state, k)
        valueEncoding.encode(state, v[k])
      }
    },
    decode(state) {
      const out = {}
      const keys = uint.decode(state)
      for (let i = 0; i < keys; i++) {
        setOwn(out, keyEncoding.decode(state), valueEncoding.decode(state))
      }
      return out
    }
  }
})

exports.stringRecord = record(utf8, utf8)

exports.orderedStringRecord = orderedRecord(utf8, utf8)

// Keys order by their own UTF-8 bytes, not by the bytes the key encoding frames
// them in.
function sortedKeys(v) {
  const keys = Object.keys(v)
  const bytes = new Map(keys.map((k) => [k, b4a.from(k, 'utf8')]))

  return keys.sort((a, b) => b4a.compare(bytes.get(a), bytes.get(b)))
}

// Assigning to __proto__ would replace the prototype of the object rather than
// add a key, so it is defined as an own property like JSON.parse does.
function setOwn(o, key, value) {
  if (key === '__proto__') {
    Object.defineProperty(o, key, { value, writable: true, enumerable: true, configurable: true })
  } else {
    o[key] = value
  }
}

function getType(o) {
  if (o === null || o === undefined) return 0
  if (typeof o === 'boolean') return 1
  if (typeof o === 'string') return 2
  if (typeof o === 'number') {
    if (Number.isInteger(o)) return o >= 0 ? 4 : 5
    return 6
  }
  if (b4a.isBuffer(o)) return 3
  if (Array.isArray(o)) return 7
  if (o instanceof Date) return 9
  if (typeof o === 'object') return 8

  throw new Error('Unsupported type for ' + o)
}

exports.from = function from(enc) {
  if (typeof enc === 'string') return fromNamed(enc)
  if (enc.preencode) return enc
  if (enc.encodingLength) return fromAbstractEncoder(enc)
  return fromCodec(enc)
}

function fromNamed(enc) {
  switch (enc) {
    case 'ascii':
      return raw.ascii
    case 'utf-8':
    case 'utf8':
      return raw.utf8
    case 'hex':
      return raw.hex
    case 'base64':
      return raw.base64
    case 'utf16-le':
    case 'utf16le':
    case 'ucs-2':
    case 'ucs2':
      return raw.ucs2
    case 'ndjson':
      return raw.ndjson
    case 'json':
      return raw.json
    case 'binary':
    default:
      return raw.binary
  }
}

function fromCodec(enc) {
  let tmpM = null
  let tmpBuf = null

  return {
    preencode(state, m) {
      tmpM = m
      tmpBuf = enc.encode(m)
      state.end += tmpBuf.byteLength
    },
    encode(state, m) {
      raw.encode(state, m === tmpM ? tmpBuf : enc.encode(m))
      tmpM = tmpBuf = null
    },
    decode(state) {
      return enc.decode(raw.decode(state))
    }
  }
}

function fromAbstractEncoder(enc) {
  return {
    preencode(state, m) {
      state.end += enc.encodingLength(m)
    },
    encode(state, m) {
      enc.encode(m, state.buffer, state.start)
      state.start += enc.encode.bytes
    },
    decode(state) {
      const m = enc.decode(state.buffer, state.start, state.end)
      state.start += enc.decode.bytes
      return m
    }
  }
}

exports.encode = function encode(enc, m) {
  const state = exports.state()
  enc.preencode(state, m)
  state.buffer = b4a.allocUnsafe(state.end)
  enc.encode(state, m)
  return state.buffer
}

exports.decode = function decode(enc, buffer) {
  return enc.decode(exports.state(0, buffer.byteLength, buffer))
}

function zigZagDecodeInt(n) {
  return n === 0 ? n : (n & 1) === 0 ? n / 2 : -(n + 1) / 2
}

function zigZagEncodeInt(n, alt) {
  validateInt(n, alt)
  // 0, -1, 1, -2, 2, ...
  return n < 0 ? 2 * -n - 1 : n === 0 ? 0 : 2 * n
}

function zigZagDecodeBigInt(n) {
  return (n & 1n) === 0n ? n >> 1n : ~(n >> 1n)
}

function zigZagEncodeBigInt(n) {
  // 0, -1, 1, -2, 2, ...
  return n < 0n ? ~(n << 1n) : n << 1n
}

function validateSafeUint(n, alt) {
  if (n <= Number.MAX_SAFE_INTEGER) return n // Handles NaN as well

  throw outsideUintRange(alt)
}

function validateSafeInt(n, alt) {
  if (n <= Number.MAX_SAFE_INTEGER) return n

  throw outsideIntRange(alt)
}

function validateUint(n, alt) {
  if (!Number.isInteger(n)) throw uintNotInteger()
  if (!(n >= 0 && n <= Number.MAX_SAFE_INTEGER)) throw outsideUintRange(alt)
  return n
}

function validateInt(n, alt) {
  if (!Number.isInteger(n)) throw intNotInteger()
  if (!(n >= MIN_SAFE_INT && n <= MAX_SAFE_INT)) throw outsideIntRange(alt)
  return n
}

function validateFloat(n) {
  if (typeof n !== 'number') throw floatNotNumber()
}

function validateBigUint(n) {
  if (n >= 0n) return n

  throw negativeBigUint()
}

function validateWidth(n, max) {
  if (!Number.isInteger(n)) throw uintNotInteger()
  if (!(n >= 0 && n <= max)) throw outsideWidth(max)
  return n
}

function validateBigWidth(n, max) {
  if (n >= 0n && n <= max) return n

  throw outsideWidth(max)
}

// The validations above sit on the hottest paths in the library and are small
// enough to be inlined, which building a message inline would put a stop to.
// Kept out here, the message costs nothing until it is actually thrown.

function outsideUintRange(alt) {
  const range = `uint must be between 0 and ${Number.MAX_SAFE_INTEGER}`
  return new RangeError(alt ? `${range}, use ${alt}` : range)
}

function outsideIntRange(alt) {
  const range = `int must be between ${MIN_SAFE_INT} and ${MAX_SAFE_INT}`
  return new RangeError(alt ? `${range}, use ${alt}` : range)
}

function negativeBigUint() {
  return new RangeError('biguint must not be negative')
}

function uintNotInteger() {
  return new TypeError('uint must be an integer')
}

function intNotInteger() {
  return new TypeError('int must be an integer')
}

function floatNotNumber() {
  return new TypeError('float must be a number')
}

function outsideWidth(max) {
  return new RangeError(`value must be between 0 and ${max}`)
}

function wrongPartCount(name, parts) {
  return new RangeError(`${name} must have ${parts} parts`)
}

function invalidCharacter(name) {
  return new RangeError(`${name} has an invalid character`)
}

function invalidAddress(name) {
  return new RangeError(`${name} is not a valid address`)
}
