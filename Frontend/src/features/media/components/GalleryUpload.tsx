import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { CloudUpload, FileImage, X } from 'lucide-react'
import { Alert } from '../../../Components/admin/Alert'
import { Modal } from '../../../Components/admin/Modal'
import base from '../../../styles/admin.module.css'
import controls from '../../projects/components/ProjectFilters.module.css'
import actions from '../../projects/components/ProjectActions.module.css'
import { acceptedFiles } from '../fileValidation'
import { imageTypes, mediaLimits, metadataSchema } from '../mediaContract'
import { formatBytes } from '../mediaPresentation'
import type { useUploadQueue } from '../useUploadQueue'
import { TypeOptions } from './MediaFields'
import type { ImageType } from '../mediaContract'
import styles from './GalleryUpload.module.css'

function toImageType(value: string): ImageType {
  return imageTypes.find((type) => type === value) ?? 'OTHER'
}

function LocalPreview({ file }: { file: File }) {
  const image = useRef<HTMLImageElement>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const element = image.current
    if (!element) return
    const url = URL.createObjectURL(file)
    element.src = url
    return () => URL.revokeObjectURL(url)
  }, [file, failed])

  return failed
    ? <span className={styles.previewIcon}><FileImage size={20} aria-hidden="true" /></span>
    : <img ref={image} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
}

export function GalleryUpload({ queue, disabled }: {
  queue: ReturnType<typeof useUploadQueue>
  disabled: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [review, setReview] = useState(false)
  const busy = disabled || queue.pending || queue.reading || queue.checking
  const uncertain = queue.rows.some(({ state }) => state === 'uncertain')
  const ready = queue.rows.filter(({ source, state }) => source && state !== 'uncertain').length
  const progress = queue.transfer

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!busy && ready && !uncertain) void queue.send()
  }

  return (
    <section aria-label="Upload de imagens" className={styles.upload}>
      <div
        className={styles.drop}
        data-dragging={dragging}
        data-disabled={busy}
        onDragOver={(event) => {
          if (!Array.from(event.dataTransfer.types).includes('Files')) return
          event.preventDefault()
          event.dataTransfer.dropEffect = busy ? 'none' : 'copy'
          if (!busy) setDragging(true)
        }}
        onDragLeave={(event) => {
          if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false)
        }}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          if (!busy) void queue.add(Array.from(event.dataTransfer.files))
        }}
      >
        <CloudUpload size={30} strokeWidth={1.6} aria-hidden="true" />
        <h2>{dragging ? 'Solte para adicionar à fila' : 'Arraste suas imagens até aqui'}</h2>
        <p>JPEG, PNG e WebP estáticos · Até {formatBytes(mediaLimits.fileBytes)} por arquivo</p>
        <button type="button" className={base.button} disabled={busy} onClick={() => input.current?.click()}>
          Selecionar arquivos
        </button>
        <input
          ref={input}
          type="file"
          aria-label="Selecionar imagens"
          accept={acceptedFiles}
          multiple
          hidden
          disabled={busy}
          onChange={(event) => {
            void queue.add(Array.from(event.target.files ?? []))
            event.target.value = ''
          }}
        />
      </div>

      {queue.reading && <p role="status" className={styles.hint}>Verificando os arquivos selecionados…</p>}
      {queue.feedback && <Alert info>{queue.feedback}</Alert>}
      {queue.error && <Alert>{queue.error}</Alert>}
      {uncertain && (
        <div className={styles.recovery}>
          <p>{queue.reviewed
            ? 'Galeria consultada. Compare as miniaturas e legendas e remova da fila o que já estiver salvo.'
            : 'Consulte a galeria para verificar se o lote interrompido foi salvo.'}</p>
          <button type="button" className={base.button + ' ' + base.secondary} onClick={() => void queue.verify()} disabled={busy}>
            {queue.checking ? 'Conferindo…' : 'Consultar galeria novamente'}
          </button>
          <button type="button" className={base.button} disabled={busy || !queue.reviewed} onClick={() => setReview(true)}>
            Liberar reenvio
          </button>
        </div>
      )}

      {progress && (
        <div className={styles.transfer}>
          <div>
            <strong role="status">{progress.phase === 'processing'
              ? 'Servidor processando e confirmando o lote'
              : 'Enviando lote ' + progress.batch + ' de ' + progress.batches}</strong>
            <button type="button" className={base.button + ' ' + base.secondary} onClick={queue.cancel}>Cancelar envio</button>
          </div>
          {progress.phase === 'uploading' ? (
            <progress aria-label="Transferência do lote" max={100} value={progress.batchPercent} />
          ) : <progress aria-label="Processamento sem estimativa" />}
          {progress.overallPercent !== undefined && (
            <p>Transferência total · {progress.overallPercent}%</p>
          )}
        </div>
      )}

      {queue.rows.length > 0 && (
        <form className={styles.queue} noValidate onSubmit={submit}>
          <div className={styles.queueHeader}>
            <div><h2>Fila de upload</h2><p>{queue.rows.length} {queue.rows.length === 1 ? 'arquivo' : 'arquivos'}</p></div>
            <div className={styles.queueActions}>
              {ready > 1 && (
                <label>
                  <span>Tipo para toda a fila</span>
                  <select className={controls.control} value="" disabled={busy} onChange={(event) => {
                    if (event.target.value) queue.setType(toImageType(event.target.value))
                  }}>
                    <option value="">Aplicar tipo</option><TypeOptions />
                  </select>
                </label>
              )}
              <button type="button" className={base.button + ' ' + base.secondary} disabled={busy} onClick={queue.clear}>Limpar fila</button>
            </div>
          </div>
          <ul className={styles.files}>
            {queue.rows.map((row) => {
              const source = row.source
              const locked = busy || row.state === 'uncertain'
              const issues = queue.validation && source ? metadataSchema.safeParse(source.fields) : undefined
              const errors = issues && !issues.success ? issues.error.flatten().fieldErrors : undefined
              const active = progress?.ids.includes(row.id)
              const status = active ? progress?.phase === 'processing' ? 'Em processamento' : 'Em transferência'
                : row.state === 'done' ? 'Confirmado'
                  : row.state === 'rejected' ? 'Arquivo rejeitado'
                    : row.state === 'uncertain' ? 'Resultado não confirmado'
                      : row.state === 'failed' ? 'Falha no lote' : 'Aguardando envio'
              return (
                <li key={row.id} className={styles.file}>
                  <div className={styles.fileHeader}>
                    <div className={styles.preview}>
                      {source?.preview ? <LocalPreview file={source.file} /> : <span className={styles.previewIcon}><FileImage size={20} aria-hidden="true" /></span>}
                    </div>
                    <div className={styles.fileName}>
                      <strong>{row.name}</strong>
                      <p>{formatBytes(row.bytes)} · {status}</p>
                    </div>
                    <button type="button" className={base.iconButton} disabled={busy} onClick={() => queue.remove(row.id)}
                      aria-label={'Remover da fila ' + row.name}><X size={19} aria-hidden="true" /></button>
                  </div>
                  {row.message && <p className={styles.fieldError}>{row.message}</p>}
                  {source && (
                    <div className={styles.fields}>
                      <label>Tipo
                        <select value={source.fields.type} className={controls.control} disabled={locked}
                          aria-label={'Tipo de ' + row.name} onChange={(event) => queue.edit(row.id, { type: toImageType(event.target.value) })}>
                          <TypeOptions />
                        </select>
                      </label>
                      <label>Texto alternativo
                        <input value={source.fields.alt} className={controls.control} disabled={locked} required
                          maxLength={mediaLimits.alt} aria-label={'Texto alternativo de ' + row.name}
                          aria-invalid={Boolean(errors?.alt)} aria-describedby={errors?.alt ? row.id + '-alt' : undefined}
                          onChange={(event) => queue.edit(row.id, { alt: event.target.value })} />
                        {errors?.alt && <span id={row.id + '-alt'} className={styles.fieldError}>{errors.alt[0]}</span>}
                      </label>
                      <label>Legenda
                        <input value={source.fields.caption} className={controls.control} disabled={locked}
                          maxLength={mediaLimits.caption} aria-label={'Legenda de ' + row.name}
                          onChange={(event) => queue.edit(row.id, { caption: event.target.value })} />
                      </label>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
          <div className={styles.send}>
            {queue.validation && <p role="alert">Preencha o texto alternativo das imagens antes do envio.</p>}
            <button type="submit" className={base.button} disabled={busy || !ready || uncertain}>
              {queue.pending ? 'Envio em andamento…' : 'Enviar imagens'}
            </button>
          </div>
        </form>
      )}
      <Modal title="Liberar reenvio do lote?" open={review} onClose={() => setReview(false)}>
        <p className={actions.dialogText}>Confirme que você conferiu a galeria e retirou da fila as imagens já salvas. Reenviar esses arquivos pode criar duplicatas.</p>
        <div className={actions.dialogActions}>
          <button type="button" className={base.button + ' ' + base.secondary} onClick={() => setReview(false)}>Cancelar</button>
          <button type="button" className={base.button} onClick={() => { queue.release(); setReview(false) }}>Conferi a galeria</button>
        </div>
      </Modal>
    </section>
  )
}
