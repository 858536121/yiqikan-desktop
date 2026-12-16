import type Svg from 'react-native-svg';

export function captureArtwork(artwork: Svg, width: number, height: number) {
  return new Promise<string>((resolve, reject) => {
    const fail = () => reject(new Error('图片生成失败，请重试'));
    const timeout = setTimeout(fail, 5000);
    try {
      artwork.toDataURL(image => {
        clearTimeout(timeout);
        if (image) resolve(image);
        else fail();
      }, { width, height });
    } catch {
      clearTimeout(timeout);
      fail();
    }
  });
}
