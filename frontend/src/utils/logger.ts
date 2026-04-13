type LogMeta = Record<string, unknown> | undefined

const appPrefix = '[LearnEnglish]'

const formatMessage = (message: string) => `${appPrefix} ${message}`

export const logger = {
  info: (message: string, meta?: LogMeta) => {
    console.info(formatMessage(message), meta ?? '')
  },
  warn: (message: string, meta?: LogMeta) => {
    console.warn(formatMessage(message), meta ?? '')
  },
  error: (message: string, meta?: LogMeta) => {
    console.error(formatMessage(message), meta ?? '')
  },
  debug: (message: string, meta?: LogMeta) => {
    console.debug(formatMessage(message), meta ?? '')
  },
}
