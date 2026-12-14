import { useState } from 'react'
import { ImageOff } from 'lucide-react'
import { technicalImage } from '../mediaContract'
import type { GalleryImage, Variant } from '../mediaContract'
import { previewSource } from '../mediaPresentation'
import styles from './MediaGallery.module.css'

export function MediaImage({ image, size, eager = false, zoom = 100 }: {
  image: GalleryImage
  size: Variant
  eager?: boolean
  zoom?: number
}) {
  const source = previewSource(image, size)
  const [failed, setFailed] = useState<string>()
  const large = size === 'large'
  return (
    <div
      className={styles.picture}
      data-technical={technicalImage(image.type)}
      data-large={large}
      data-zoomed={zoom > 100}
      style={large && zoom > 100 ? { width: zoom + '%' } : undefined}
    >
      {source && source !== failed ? (
        <img draggable={false} src={source} alt={image.alt} loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => setFailed(source)} />
      ) : (
        <span className={styles.missing} role="img" aria-label="Prévia indisponível">
          <ImageOff size={25} strokeWidth={1.5} aria-hidden="true" /> Prévia indisponível
        </span>
      )}
    </div>
  )
}
