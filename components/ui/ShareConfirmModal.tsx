import {
  ShareConfirmModalContent,
  type ShareConfirmModalContentProps,
} from './ShareConfirmModalContent';

export interface ShareConfirmModalProps extends ShareConfirmModalContentProps {
  visible: boolean;
}

export function ShareConfirmModal({
  visible,
  onConfirm,
  canIncludeNotes,
  errorMessage,
  onCancel,
  onCloseReady,
}: ShareConfirmModalProps) {
  if (!visible) return null;

  return (
    <ShareConfirmModalContent
      onConfirm={onConfirm}
      canIncludeNotes={canIncludeNotes}
      errorMessage={errorMessage}
      onCancel={onCancel}
      onCloseReady={onCloseReady}
    />
  );
}
