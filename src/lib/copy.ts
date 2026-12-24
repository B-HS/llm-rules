export const COPY_FEEDBACK_MS = 2000
export const COPY_LABEL = { idle: '복사', copied: '복사됨', failed: '복사 실패' } as const

export const copyText = async (text: string) => {
    try {
        await navigator.clipboard.writeText(text)
        return 'copied'
    } catch {
        return 'failed'
    }
}
