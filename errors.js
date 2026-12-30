// Thrown when the data being decoded does not hold a valid value
module.exports = class DecodingError extends Error {
  constructor(msg) {
    super(msg)
    this.code = 'DECODING_ERROR'
  }

  get name() {
    return 'DecodingError'
  }
}
