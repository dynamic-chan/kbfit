// 소프트 키보드가 열려 있는지. 배너를 키보드가 열린 동안 숨기는 데 쓴다(docs/screens.md 3절).
import { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';

export function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(Keyboard.isVisible());
  useEffect(() => {
    // Android 는 *Did*, iOS 는 *Will* 이벤트가 먼저 오지만 Did 이벤트는 양쪽에서 모두 온다.
    const show = Keyboard.addListener('keyboardDidShow', () => setVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return visible;
}
