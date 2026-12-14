import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Download, Minus, Plus } from 'lucide-react'
import { Modal } from '../../../Components/admin/Modal'
import { Alert } from '../../../Components/admin/Alert'
import base from '../../../styles/admin.module.css'
import { imageTypeLabels } from '../mediaContract'
import type { GalleryImage } from '../mediaContract'
import { mediaErrorMessage } from '../mediaErrors'
import { displayName, formatBytes, formatDimensions, originalSource, variantLabels } from '../mediaPresentation'
import { imageQuery } from '../mediaQueries'
import { MediaImage } from './MediaImage'
import styles from './ImageViewer.module.css'

const zoomLevels = [100, 150, 200, 300]

export function ImageViewer({ projectId, image, images, onSelect, onClose }: {
  projectId: string
  image: GalleryImage
  images: GalleryImage[]
  onSelect: (image: GalleryImage) => void
  onClose: () => void
}) {
  const [zoom, setZoom] = useState(0)
  const query = useQuery({ ...imageQuery(projectId, image.id), placeholderData: image })
  const detail = query.data ?? image
  const index = images.findIndex(({ id }) => id === image.id)
  const original = originalSource(detail)

  function navigate(step: number) {
    const target = images[index + step]
    if (index >= 0 && target) {
      setZoom(0)
      onSelect(target)
    }
  }

  return (
    <Modal title={displayName(detail)} open wide onClose={onClose} onKeyDown={(event) => {
      if (zoom > 0 && event.target instanceof HTMLElement && event.target.closest('[data-zoom-scroll]')) return
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        navigate(event.key === 'ArrowLeft' ? -1 : 1)
      }
    }}>
      <div className={styles.tools}>
        <div className={styles.group}>
          <button type="button" className={base.iconButton} aria-label="Imagem anterior" disabled={index <= 0}
            onClick={() => navigate(-1)}><ChevronLeft size={21} aria-hidden="true" /></button>
          <span role="status">{index + 1} de {images.length}</span>
          <button type="button" className={base.iconButton} aria-label="Próxima imagem" disabled={index < 0 || index + 1 >= images.length}
            onClick={() => navigate(1)}><ChevronRight size={21} aria-hidden="true" /></button>
        </div>
        <div className={styles.group}>
          <button type="button" className={base.iconButton} aria-label="Reduzir zoom" disabled={zoom === 0}
            onClick={() => setZoom(zoom - 1)}><Minus size={18} aria-hidden="true" /></button>
          <span aria-live="polite">{zoomLevels[zoom]}%</span>
          <button type="button" className={base.iconButton} aria-label="Ampliar zoom" disabled={zoom === zoomLevels.length - 1}
            onClick={() => setZoom(zoom + 1)}><Plus size={18} aria-hidden="true" /></button>
          <button type="button" className={base.button + ' ' + base.secondary} onClick={onClose}>Fechar</button>
        </div>
      </div>
      {query.isError && (
        <Alert>{mediaErrorMessage(query.error, 'Não foi possível atualizar as informações da imagem.')}</Alert>
      )}
      <div className={styles.canvas} tabIndex={0} data-zoom-scroll aria-label="Imagem ampliada com área de rolagem">
        <MediaImage key={image.id} image={detail} size="large" eager zoom={zoomLevels[zoom]} />
      </div>
      <div className={styles.details}>
        <p>{imageTypeLabels[detail.type]} · {formatDimensions(detail.width, detail.height)}</p>
        {original && <a className={base.textLink} href={original} download><Download size={17} aria-hidden="true" /> Baixar original</a>}
      </div>
      {detail.alt && detail.alt !== displayName(detail) && <p className={styles.alt}>{detail.alt}</p>}
      <details className={styles.technical}>
        <summary>Informações técnicas</summary>
        <dl>
          {detail.original ? (
            <div><dt>Original</dt><dd>{detail.original.format.toUpperCase()} · {formatDimensions(detail.width, detail.height)} · {formatBytes(detail.original.sizeBytes)}</dd></div>
          ) : <div><dt>Original</dt><dd>Indisponível para esta imagem</dd></div>}
          {detail.variants?.map((variant) => (
            <div key={variant.kind}>
              <dt>{variantLabels[variant.kind]}</dt>
              <dd>WebP · {formatDimensions(variant.width, variant.height)} · {formatBytes(variant.sizeBytes)}</dd>
            </div>
          ))}
        </dl>
      </details>
    </Modal>
  )
}
