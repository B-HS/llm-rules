import type { FC, MouseEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { copyText, COPY_FEEDBACK_MS, COPY_LABEL } from '@/lib/copy'

type MarkdownContentProps = {
    html: string
}

export const MarkdownContent: FC<MarkdownContentProps> = ({ html }) => {
    const navigate = useNavigate()
    const base = import.meta.env.BASE_URL

    const handleCopyCode = async (button: Element) => {
        const code = button.parentElement?.querySelector('pre')?.textContent ?? ''
        button.textContent = COPY_LABEL[await copyText(code.trimEnd())]
        setTimeout(() => {
            button.textContent = COPY_LABEL.idle
        }, COPY_FEEDBACK_MS)
    }

    const handleClick = (event: MouseEvent<HTMLDivElement>) => {
        const target = event.target as HTMLElement
        const copyButton = target.closest('[data-copy-code]')
        if (copyButton) {
            void handleCopyCode(copyButton)
            return
        }
        const anchor = target.closest('a')
        if (!anchor) return
        const href = anchor.getAttribute('href')
        if (!href || anchor.hasAttribute('target')) return
        if (/^(https?:|mailto:|#)/.test(href)) return
        if (href.startsWith(base)) {
            event.preventDefault()
            navigate('/' + href.slice(base.length))
        }
    }

    return (
        <div
            className='prose prose-neutral max-w-none dark:prose-invert prose-headings:font-semibold prose-pre:bg-muted/60'
            onClick={handleClick}
            dangerouslySetInnerHTML={{ __html: html }}
        />
    )
}
