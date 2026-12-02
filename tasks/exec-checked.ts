import { exec } from 'fire-keeper'

export const execChecked = async (command: string): Promise<string> => {
  const [code, output] = await exec(command)
  if (code !== 0) throw new Error(`${command} exited with code ${code}`)
  return output.trim()
}
