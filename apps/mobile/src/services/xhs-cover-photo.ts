import { requireOptionalNativeModule } from 'expo';

const TARGET_WIDTH = 720;
const TARGET_HEIGHT = 960;
const TARGET_RATIO = TARGET_WIDTH / TARGET_HEIGHT; // 3:4

export function canPickXhsCoverPhoto(): boolean {
  return Boolean(
    requireOptionalNativeModule('ExponentImagePicker') &&
    requireOptionalNativeModule('ExpoImageManipulator'),
  );
}

/**
 * Picks a user screenshot/photo from the album and center-crops it to a 3:4
 * JPEG data URI so InviteArtwork can compose a unique, non-duplicated cover.
 */
export async function selectXhsCoverPhoto(): Promise<string | null> {
  if (!canPickXhsCoverPhoto()) {
    throw new Error('当前安装包暂不支持相册套框，可直接发图或升级安装包');
  }
  const picker = await import('expo-image-picker');
  let result: Awaited<ReturnType<typeof picker.launchImageLibraryAsync>>;
  try {
    result = await picker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      allowsMultipleSelection: false,
      quality: 0.9,
      exif: false,
      base64: false,
    });
  } catch {
    throw new Error('未能打开相册，请检查相册权限后重试');
  }
  if (result.canceled) return null;
  const asset = result.assets?.[0];
  if (
    !asset ||
    typeof asset.uri !== 'string' ||
    !asset.uri.startsWith('file://') ||
    !Number.isFinite(asset.width) ||
    !Number.isFinite(asset.height) ||
    asset.width < 100 ||
    asset.height < 100 ||
    asset.width > 12000 ||
    asset.height > 12000 ||
    (asset.fileSize ?? 0) > 20 * 1024 * 1024
  ) {
    throw new Error('这张图片无法处理，请换一张清晰截图或照片（20 MB 以内）');
  }

  const { ImageManipulator, SaveFormat } = await import('expo-image-manipulator');
  const context = ImageManipulator.manipulate(asset.uri);
  let image: Awaited<ReturnType<typeof context.renderAsync>> | undefined;
  try {
    const srcRatio = asset.width / asset.height;
    let cropW = asset.width;
    let cropH = asset.height;
    let originX = 0;
    let originY = 0;
    if (srcRatio > TARGET_RATIO) {
      cropW = Math.round(asset.height * TARGET_RATIO);
      originX = Math.max(0, Math.floor((asset.width - cropW) / 2));
    } else if (srcRatio < TARGET_RATIO) {
      cropH = Math.round(asset.width / TARGET_RATIO);
      originY = Math.max(0, Math.floor((asset.height - cropH) / 2));
    }
    context.crop({ originX, originY, width: cropW, height: cropH });
    context.resize({ width: TARGET_WIDTH, height: TARGET_HEIGHT });
    image = await context.renderAsync();
    const output = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.82, base64: true });
    if (!output.base64 || output.base64.length > 900_000) {
      throw new Error('图片处理失败，请换一张照片试试');
    }
    return `data:image/jpeg;base64,${output.base64}`;
  } catch (error) {
    if (error instanceof Error && error.message.includes('图片处理失败')) throw error;
    throw new Error('图片处理失败，请换一张照片试试');
  } finally {
    image?.release();
    context.release();
  }
}
