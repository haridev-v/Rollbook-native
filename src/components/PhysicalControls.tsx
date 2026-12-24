import React from 'react';
import { Minus, Plus } from 'lucide-react';
import {
  TactileEventKind,
  TactileTuning,
  triggerTactileFeedback,
} from '../lib/tactileEngine';
import { ButtonKnurlLayer } from '../lib/buttonMaterialGl';

interface FeedbackProps {
  tactileTuning?: TactileTuning;
  hapticsEnabled?: boolean;
  mechanicalSoundEnabled?: boolean;
  tactileEvent?: TactileEventKind;
}

export interface MachinedButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    FeedbackProps {
  variant?: 'panel' | 'accent' | 'active' | 'dark-surface';
  size?: 'sm' | 'md' | 'lg';
}

/**
 * Reusable machined physical control button.
 * Couples engraved depression physics, active camera tactile feedback, fillet radius,
 * real GPU concentric-lathe knurling for precision cameras, and the fixed UI scene light.
 */
export const MachinedButton: React.FC<MachinedButtonProps> = ({
  variant = 'panel',
  size = 'md',
  tactileTuning,
  hapticsEnabled = true,
  mechanicalSoundEnabled = false,
  tactileEvent = 'depress',
  className = '',
  style,
  onClick,
  disabled,
  children,
  type = 'button',
  ...rest
}) => {
  const variantClass =
    variant === 'accent'
      ? 'rb-machined-key-accent text-white'
      : variant === 'active'
        ? 'rb-panel-btn-active'
        : variant === 'dark-surface'
          ? 'rb-engraved-control bg-white/15 hover:bg-white/22 text-white border border-white/18'
          : 'rb-panel-btn';

  const sizeClass =
    size === 'sm'
      ? 'px-2.5 py-1.5 text-xs'
      : size === 'lg'
        ? 'px-4 py-2.5 text-xs sm:text-sm'
        : 'px-3.5 py-2 text-xs';

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (tactileTuning) {
      triggerTactileFeedback(tactileTuning, tactileEvent, {
        hapticsEnabled,
        soundEnabled: mechanicalSoundEnabled,
      });
    }
    onClick?.(e);
  };

  return (
    <button
      type={type}
      disabled={disabled}
      data-physical-control="true"
      onClick={handleClick}
      className={`relative overflow-hidden ${variantClass} ${sizeClass} inline-flex items-center justify-center gap-1.5 font-bold cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${className}`}
      style={{
        borderRadius: 'clamp(8px, calc(var(--rb-deck-radius, 20px) * 0.62), 14px)',
        ...(variant === 'accent' ? { backgroundColor: 'var(--rb-accent)' } : {}),
        ...style,
      }}
      {...rest}
    >
      {variant !== 'dark-surface' && (
        <ButtonKnurlLayer accent={variant === 'accent' || variant === 'active'} />
      )}
      <span className="relative z-10 inline-flex items-center justify-center gap-1.5">
        {children}
      </span>
    </button>
  );
};

export interface EngravedChipProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    FeedbackProps {
  selected?: boolean;
}

/**
 * Reusable machined/engraved selector chip for exposure stops, priority modes, and lab controls.
 */
export const EngravedChip: React.FC<EngravedChipProps> = ({
  selected = false,
  tactileTuning,
  hapticsEnabled = true,
  mechanicalSoundEnabled = false,
  tactileEvent = 'detent',
  className = '',
  style,
  onClick,
  disabled,
  children,
  type = 'button',
  ...rest
}) => {
  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (tactileTuning) {
      triggerTactileFeedback(tactileTuning, tactileEvent, {
        hapticsEnabled,
        soundEnabled: mechanicalSoundEnabled,
      });
    }
    onClick?.(e);
  };

  return (
    <button
      type={type}
      disabled={disabled}
      data-physical-control="true"
      onClick={handleClick}
      className={`relative overflow-hidden ${selected ? 'rb-panel-btn-active' : 'rb-panel-btn'} px-2.5 py-1 text-xs font-bold tabular-nums cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${className}`}
      style={{
        borderRadius: 'clamp(7px, calc(var(--rb-deck-radius, 20px) * 0.48), 11px)',
        ...style,
      }}
      {...rest}
    >
      <ButtonKnurlLayer accent={selected} />
      <span className="relative z-10 inline-flex items-center justify-center gap-1">
        {children}
      </span>
    </button>
  );
};

export interface DetentStepperProps extends FeedbackProps {
  onDecrement: () => void;
  onIncrement: () => void;
  canDecrement?: boolean;
  canIncrement?: boolean;
  decrementLabel?: string;
  incrementLabel?: string;
  accentIncrement?: boolean;
  compact?: boolean;
  children: React.ReactNode;
}

/**
 * Reusable physical detent stepper wrapping two machined -/+ keys around a central readout.
 * Preserves any interactive click/edit behavior placed inside the center slot (e.g. click-to-edit frame counter).
 */
export const DetentStepper: React.FC<DetentStepperProps> = ({
  onDecrement,
  onIncrement,
  canDecrement = true,
  canIncrement = true,
  decrementLabel = 'Decrease',
  incrementLabel = 'Increase',
  accentIncrement = false,
  compact = false,
  tactileTuning,
  hapticsEnabled = true,
  mechanicalSoundEnabled = false,
  tactileEvent = 'advance',
  children,
}) => {
  const keyDims = compact ? 'w-8 h-8' : 'w-11 h-9';
  const radiusStyle = {
    borderRadius: 'clamp(8px, calc(var(--rb-deck-radius, 20px) * 0.58), 13px)',
  };

  const fire = () => {
    if (tactileTuning) {
      triggerTactileFeedback(tactileTuning, tactileEvent, {
        hapticsEnabled,
        soundEnabled: mechanicalSoundEnabled,
      });
    }
  };

  return (
    <div className="flex items-center justify-between gap-2.5">
      <button
        type="button"
        data-physical-control="true"
        disabled={!canDecrement}
        onClick={() => {
          fire();
          onDecrement();
        }}
        className={`relative overflow-hidden rb-machined-key ${keyDims} flex items-center justify-center disabled:opacity-30 cursor-pointer shrink-0`}
        style={radiusStyle}
        aria-label={decrementLabel}
        title={decrementLabel}
      >
        <ButtonKnurlLayer accent={false} />
        <Minus className="relative z-10 w-3.5 h-3.5" />
      </button>

      <div className="flex-1 flex items-center justify-center min-w-0">{children}</div>

      <button
        type="button"
        data-physical-control="true"
        disabled={!canIncrement}
        onClick={() => {
          fire();
          onIncrement();
        }}
        className={`relative overflow-hidden ${
          accentIncrement ? 'rb-machined-key-accent text-white hover:opacity-90' : 'rb-machined-key'
        } ${keyDims} flex items-center justify-center disabled:opacity-30 cursor-pointer shrink-0`}
        style={{
          ...radiusStyle,
          ...(accentIncrement ? { backgroundColor: 'var(--rb-accent)' } : {}),
        }}
        aria-label={incrementLabel}
        title={incrementLabel}
      >
        <ButtonKnurlLayer accent={accentIncrement} />
        <Plus className="relative z-10 w-3.5 h-3.5" />
      </button>
    </div>
  );
};
