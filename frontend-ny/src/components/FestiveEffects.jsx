import React from 'react';
import LuxuryFireworks from './LuxuryFireworks';

/**
 * Maps legacy mode names onto the new luxury fireworks & rockets engine.
 * - 'start' / 'rich'   -> rich continuous show
 * - 'subtle'           -> lighter calm sky for forms & game menus
 * - 'finale' / 'barrage' -> huge celebratory barrage
 * - 'off'              -> nothing rendered (gameplay clarity & speed)
 */
export default function FestiveEffects({ mode = 'start' }) {
  const mapped =
    mode === 'off'
      ? 'off'
      : mode === 'subtle'
        ? 'subtle'
        : mode === 'finale' || mode === 'barrage'
          ? 'barrage'
          : 'rich';
  return <LuxuryFireworks mode={mapped} />;
}
