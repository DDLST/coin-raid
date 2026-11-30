import { PROFILE_KEY } from '../Constants';
import { parseSave, type Snapshot } from './SaveSchema';

export function readManualSave(): Snapshot | null {
  return parseSave(localStorage.getItem(PROFILE_KEY));
}
