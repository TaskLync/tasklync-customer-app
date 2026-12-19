import React, { useCallback, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ActivityIndicator,
  Keyboard,
  StyleSheet,
} from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { AlertCircleIcon, CloseCircleIcon, DiscountIcon } from '../ui/Icon/icons';
import { fontFamily } from '../../design';
import { CODE_MAX_LENGTH, formatLockoutRemaining, isCodeInputValid } from '../../utils/offers';
import { AppliedDiscountChip } from './AppliedDiscountChip';
import { PROMO_FIELD_MIN_HEIGHT, PROMO_FIELD_RADIUS, PROMO_ICON_SLOT } from './promoField.tokens';
import type { usePromoCode } from '../../hooks/usePromoCode';
import { useAppTheme, useThemedStyles, type AppTheme } from '../../theme/useAppTheme';

type PromoController = ReturnType<typeof usePromoCode>;

interface PromoCodeInputProps {
  promo: PromoController;
  workerName?: string | undefined;
  /** Called when the field gains focus, so the screen can bring it above the keyboard. */
  onFocusField?: (() => void) | undefined;
  onBlurField?: (() => void) | undefined;
}


/**
 * Checkout promo code: one field with the Apply action built into it.
 *
 *   empty ─type→ ready ─Apply→ checking ─→ applied (the field becomes the applied row)
 *                                        └→ invalid / locked / network error (server message under the field)
 *
 * Validation, pricing and duplicate-request protection live in usePromoCode (server-priced, one request
 * at a time). This component only presents those states; it never computes a discount.
 */
export const PromoCodeInput: React.FC<PromoCodeInputProps> = ({ promo, workerName, onFocusField, onBlurField }) => {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const { input, status, applied, message, isBusy, isLocked, lockRemainingMs, setInput, apply, remove } = promo;
  const inputRef = useRef<TextInput>(null);
  const [focused, setFocused] = useState(false);

  const canApply = isCodeInputValid(input) && !isBusy && !isLocked;

  const onApply = useCallback(() => {
    if (!canApply) return;
    Keyboard.dismiss();
    apply();
  }, [apply, canApply]);

  const onClear = useCallback(() => {
    setInput('');
    inputRef.current?.focus();
  }, [setInput]);

  // An applied code takes the place of the field, in the same footprint.
  if (applied && status === 'applied') {
    return (
      <Animated.View layout={LinearTransition.duration(180)}>
        <AppliedDiscountChip applied={applied} workerName={workerName} onRemove={remove} disabled={isBusy} />
      </Animated.View>
    );
  }

  const hasError = (status === 'invalid' || status === 'error' || status === 'locked') && Boolean(message);
  const hasText = input.length > 0;

  return (
    <Animated.View layout={LinearTransition.duration(180)}>
      {/* The whole row focuses the input, so the touch target is the full field, not just the text. */}
      <Pressable
        onPress={() => inputRef.current?.focus()}
        disabled={isBusy || isLocked}
        accessible={false}
        style={[
          styles.field,
          focused && styles.fieldFocused,
          hasError && styles.fieldError,
          isLocked && styles.fieldLocked,
        ]}
      >
        <View style={[styles.iconSlot, hasError && styles.iconSlotError]}>
          <DiscountIcon size={18} color={hasError ? colors.textDanger : colors.textGreen} strokeWidth={2} />
        </View>

        <TextInput
          ref={inputRef}
          style={[styles.input, hasText ? styles.inputCode : styles.inputPlaceholder]}
          value={input}
          onChangeText={setInput}
          onFocus={() => {
            setFocused(true);
            onFocusField?.();
          }}
          onBlur={() => {
            setFocused(false);
            onBlurField?.();
          }}
          onSubmitEditing={onApply}
          placeholder="Enter promo code"
          placeholderTextColor={colors.placeholder}
          selectionColor={colors.textGreen}
          cursorColor={colors.textGreen}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          spellCheck={false}
          importantForAutofill="no"
          returnKeyType="done"
          maxLength={CODE_MAX_LENGTH}
          editable={!isBusy && !isLocked}
          accessibilityLabel="Promo code"
          accessibilityHint="Enter a code, then tap Apply"
        />

        {hasText && !isBusy && !isLocked ? (
          <Pressable
            onPress={onClear}
            hitSlop={8}
            style={styles.clearBtn}
            accessibilityRole="button"
            accessibilityLabel="Clear promo code"
          >
            <CloseCircleIcon size={18} color={colors.textMuted} strokeWidth={2} />
          </Pressable>
        ) : null}

        <Pressable
          onPress={onApply}
          disabled={!canApply}
          hitSlop={4}
          style={({ pressed }) => [styles.applyBtn, pressed && canApply && styles.applyBtnPressed]}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canApply, busy: isBusy }}
          accessibilityLabel={isBusy ? 'Checking promo code' : 'Apply promo code'}
        >
          {isBusy ? (
            <ActivityIndicator size="small" color={colors.textGreen} />
          ) : (
            <Text style={[styles.applyText, !canApply && styles.applyTextDisabled]}>Apply</Text>
          )}
        </Pressable>
      </Pressable>

      {hasError ? (
        <Animated.View
          entering={FadeIn.duration(160)}
          exiting={FadeOut.duration(100)}
          style={styles.messageRow}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          <AlertCircleIcon size={14} color={colors.textDanger} style={styles.messageIcon} />
          <View style={styles.messageTextWrap}>
            <Text style={styles.errorText}>{message}</Text>
            {isLocked ? (
              <Text style={styles.hintText}>
                You can try again in about {formatLockoutRemaining(lockRemainingMs)}.
              </Text>
            ) : null}
          </View>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
};

const createStyles = ({ colors }: AppTheme) => StyleSheet.create({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: PROMO_FIELD_MIN_HEIGHT,
    paddingLeft: 10,
    paddingRight: 6,
    borderRadius: PROMO_FIELD_RADIUS,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgCard,
  },
  // Same border width in every state: only the colour changes, so nothing shifts.
  fieldFocused: {
    borderColor: colors.textPrimary,
  },
  fieldError: {
    borderColor: colors.borderError,
  },
  fieldLocked: {
    opacity: 0.55,
  },
  iconSlot: {
    width: PROMO_ICON_SLOT,
    height: PROMO_ICON_SLOT,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryTint,
  },
  iconSlotError: {
    backgroundColor: colors.dangerLight,
  },
  input: {
    flex: 1,
    minHeight: 48,
    marginLeft: 12,
    paddingVertical: 0,
    fontSize: 15,
    color: colors.textPrimary,
  },
  // Empty: a calm, readable prompt. Typed: the code reads like a code.
  inputPlaceholder: {
    fontFamily: fontFamily.jakarta.medium,
    letterSpacing: 0,
  },
  inputCode: {
    fontFamily: fontFamily.inter.semiBold,
    letterSpacing: 1.2,
  },
  clearBtn: {
    width: 32,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyBtn: {
    minWidth: 72,
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyBtnPressed: {
    backgroundColor: colors.primaryTint,
  },
  applyText: {
    fontFamily: fontFamily.jakarta.bold,
    fontSize: 14.5,
    letterSpacing: 0.2,
    color: colors.textGreen,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  applyTextDisabled: {
    color: colors.textMuted,
  },
  messageRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 8,
    paddingHorizontal: 2,
  },
  messageIcon: {
    marginTop: 2,
  },
  messageTextWrap: {
    flex: 1,
  },
  errorText: {
    fontFamily: fontFamily.jakarta.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textDanger,
  },
  hintText: {
    fontFamily: fontFamily.jakarta.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.textSecondary,
    marginTop: 2,
  },
});
