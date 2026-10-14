import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import * as ImagePicker from 'expo-image-picker';
import { auth, storage } from './config';

/** Convert a Blob to a Base64 data URI for Firestore fallback storage. */
const blobToBase64 = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

/**
 * Request camera permissions and take a photo
 */
export const takePhotoWithCamera = async () => {
  try {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      throw new Error('Camera permission is required to take photos.');
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.35, // Compact compression (~35-60KB) for fast sync and storage
    });

    if (result.canceled || !result.assets || !result.assets.length) {
      return null;
    }

    return result.assets[0].uri;
  } catch (error) {
    if (__DEV__) console.warn('Camera launch failed:', error?.message);
    const msg = error?.message || '';
    if (msg.includes('permission')) {
      throw error;
    }
    // If device/emulator has no camera hardware
    throw new Error('Camera is not available on this device or simulator. Please choose from gallery instead.');
  }
};

/**
 * Request photo library permissions and pick an image
 */
export const pickImageFromLibrary = async () => {
  const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (status !== 'granted') {
    throw new Error('Photo library permission is required to select photos.');
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 0.35, // Compact compression (~35-60KB) for fast sync and storage
  });

  if (result.canceled || !result.assets || !result.assets.length) {
    return null;
  }

  return result.assets[0].uri;
};

/**
 * Upload local file URI to Firebase Storage and return download URL.
 * Upload to Firebase Storage when available; otherwise save a compressed data URI
 * in the ticket document so photos still work on the Spark plan.
 */
export const uploadImageToFirebase = async (uri, folder = 'tickets') => {
  if (!uri) return null;

  if (uri.startsWith('data:image') || uri.startsWith('http://') || uri.startsWith('https://')) {
    return uri;
  }

  try {
    const response = await fetch(uri);
    const blob = await response.blob();

    try {
      const ownerId = auth.currentUser?.uid || 'guest';
      const randomId = Math.random().toString(36).substring(2, 9);
      const fileName = `${folder}/${ownerId}/${Date.now()}_${randomId}.jpg`;
      const storageRef = ref(storage, fileName);

      await uploadBytes(storageRef, blob, { contentType: blob.type || 'image/jpeg' });
      return await getDownloadURL(storageRef);
    } catch (storageError) {
      if (__DEV__) console.warn('Storage unavailable; using compressed Firestore photo fallback:', storageError?.message);
      return await blobToBase64(blob);
    }
  } catch (error) {
    if (__DEV__) console.warn('Image processing fallback failed:', error?.message);
    return uri;
  }
};
