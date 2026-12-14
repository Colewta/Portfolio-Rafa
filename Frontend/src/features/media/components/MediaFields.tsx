import { imageTypeLabels, imageTypes } from '../mediaContract'

export function TypeOptions() {
  return imageTypes.map((type) => <option key={type} value={type}>{imageTypeLabels[type]}</option>)
}
