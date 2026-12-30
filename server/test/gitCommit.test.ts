import { describe, it, expect, vi } from 'vitest'
import { gitExecutable, readGitCommit, DEFAULT_GIT_EXECUTABLE } from '../utils/gitCommit'

describe('gitExecutable', () => {
  it('uses the usual Linux place when GIT_EXECUTABLE is not set', () => {
    expect(gitExecutable({})).toBe('/usr/bin/git')
    expect(gitExecutable({ GIT_EXECUTABLE: '  ' })).toBe(DEFAULT_GIT_EXECUTABLE)
  })

  it('takes a full path from GIT_EXECUTABLE, on macOS and on Windows', () => {
    expect(gitExecutable({ GIT_EXECUTABLE: '/opt/homebrew/bin/git' })).toBe('/opt/homebrew/bin/git')
    expect(gitExecutable({ GIT_EXECUTABLE: 'C:\\Program Files\\Git\\cmd\\git.exe' })).toBe(
      'C:\\Program Files\\Git\\cmd\\git.exe'
    )
  })

  it('refuses a GIT_EXECUTABLE that is not a full path', () => {
    expect(() => gitExecutable({ GIT_EXECUTABLE: 'git' })).toThrow(
      'GIT_EXECUTABLE must be the full path to git'
    )
    expect(() => gitExecutable({ GIT_EXECUTABLE: './bin/git' })).toThrow(
      'GIT_EXECUTABLE must be the full path to git'
    )
  })
})

describe('readGitCommit', () => {
  it('starts git by its full path, never by its bare name', () => {
    const run = vi.fn(() => 'abc123\n')
    expect(readGitCommit({}, run as any)).toBe('abc123')
    expect(run).toHaveBeenCalledWith('/usr/bin/git', ['rev-parse', 'HEAD'], { encoding: 'utf-8' })
  })

  it('starts the git named by GIT_EXECUTABLE', () => {
    const run = vi.fn(() => 'def456\n')
    readGitCommit({ GIT_EXECUTABLE: '/opt/homebrew/bin/git' }, run as any)
    expect(run.mock.calls[0][0]).toBe('/opt/homebrew/bin/git')
  })
})
