import { execFileSync } from 'child_process'

export const DEFAULT_GIT_EXECUTABLE = '/usr/bin/git'

// Where git is: GIT_EXECUTABLE (for macOS or Windows), else the usual Linux place
export function gitExecutable(env: Record<string, string | undefined> = process.env): string {
  const configured = env.GIT_EXECUTABLE?.trim()
  if (!configured) return DEFAULT_GIT_EXECUTABLE
  // Only a full path is accepted, so the PATH setting never chooses the program
  if (!configured.startsWith('/') && !/^[A-Za-z]:[\\/]/.test(configured)) {
    throw new Error(
      `GIT_EXECUTABLE must be the full path to git, for example ${DEFAULT_GIT_EXECUTABLE}, but it is "${configured}".`
    )
  }
  return configured
}

// The checkout's commit, asked of git at its full path and without a shell
export function readGitCommit(
  env: Record<string, string | undefined> = process.env,
  run: typeof execFileSync = execFileSync
): string {
  return String(run(gitExecutable(env), ['rev-parse', 'HEAD'], { encoding: 'utf-8' })).trim()
}
