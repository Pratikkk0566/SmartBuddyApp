import { useEffect, useState } from "react";
import { Keyboard, KeyboardEvent, Platform } from "react-native";

export interface KeyboardState {
  isVisible: boolean;
  keyboardHeight: number;
  dismiss: () => void;
}

export function useKeyboard(): KeyboardState {
  const [keyboardState, setKeyboardState] = useState<{
    isVisible: boolean;
    keyboardHeight: number;
  }>({
    isVisible: false,
    keyboardHeight: 0,
  });

  useEffect(() => {
    const showEvent =
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent =
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";

    function onShow(e: KeyboardEvent) {
      setKeyboardState({
        isVisible: true,
        keyboardHeight: e.endCoordinates ? e.endCoordinates.height : 260,
      });
    }

    function onHide() {
      setKeyboardState({
        isVisible: false,
        keyboardHeight: 0,
      });
    }

    const showSub = Keyboard.addListener(showEvent, onShow);
    const hideSub = Keyboard.addListener(hideEvent, onHide);

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  return {
    isVisible: keyboardState.isVisible,
    keyboardHeight: keyboardState.keyboardHeight,
    dismiss: () => Keyboard.dismiss(),
  };
}

