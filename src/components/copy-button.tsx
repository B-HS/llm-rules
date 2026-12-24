import { useState, type FC } from 'react'
import { Check, Copy } from '@phosphor-icons/react/dist/ssr'
import { Button } from '@/components/ui/button'
import { copyText, COPY_FEEDBACK_MS, COPY_LABEL } from '@/lib/copy'

type CopyButtonProps = {
    text: string
    label: string
}

export const CopyButton: FC<CopyButtonProps> = ({ text, label }) => {
    const [status, setStatus] = useState<keyof typeof COPY_LABEL>('idle')

    const handleCopy = async () => {
        setStatus(await copyText(text))
        setTimeout(() => setStatus('idle'), COPY_FEEDBACK_MS)
    }

    return (
        <Button variant='outline' size='xs' aria-label={`${label} 복사`} onClick={handleCopy}>
            {status === 'copied' ? <Check data-icon='inline-start' /> : <Copy data-icon='inline-start' />}
            <span aria-live='polite'>{COPY_LABEL[status]}</span>
        </Button>
    )
}
