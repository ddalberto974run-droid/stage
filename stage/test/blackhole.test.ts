import assert from 'node:assert/strict'
import { test } from 'node:test'
import { blackHoleInput, labelsReadable, loopbackCapture, recordMicDefault } from '../src/devices'

const input = (deviceId: string, label: string) => ({ kind: 'audioinput' as const, deviceId, label })

test('a BlackHole input is found by name, and the 2-channel device is preferred', () => {
  const devices = [input('mic', 'MacBook Microphone'), input('bh16', 'BlackHole 16ch'), input('bh2', 'BlackHole 2ch')]
  assert.equal(blackHoleInput(devices)?.deviceId, 'bh2')
  assert.equal(blackHoleInput([input('x', 'blackhole 2ch')])?.deviceId, 'x')
  assert.equal(blackHoleInput([input('mic', 'MacBook Microphone')]), null)
  assert.equal(blackHoleInput([{ kind: 'audioinput', deviceId: 'default', label: 'BlackHole 2ch' }]), null)
})

test('blank labels are not treated as a readable device list', () => {
  assert.equal(labelsReadable([input('a', ''), input('b', '')]), false)
  assert.equal(labelsReadable([input('a', ''), input('b', 'BlackHole 2ch')]), true)
})

test('recording includes the microphone by default only for BlackHole, unless the user chose', () => {
  assert.equal(recordMicDefault(undefined, true), true)
  assert.equal(recordMicDefault(undefined, false), false)
  assert.equal(recordMicDefault(false, true), false)
  assert.equal(recordMicDefault(true, false), true)
})

test('loopback capture is recognised from the device name alone', () => {
  assert.equal(loopbackCapture('BlackHole 2ch'), true)
  assert.equal(loopbackCapture('MacBook Microphone'), false)
})
