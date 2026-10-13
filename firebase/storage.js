import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import * as ImagePicker from 'expo-image-picker';
import { auth, storage } from './config';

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
      quality: 0.7,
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
    quality: 0.7,
  });

  if (result.canceled || !result.assets || !result.assets.length) {
    return null;
  }

  return result.assets[0].uri;
};

/**
 * Upload local file URI to Firebase Storage and return download URL.
 * Gracefully falls back to local URI if offline or unconfigured.
 */
export const uploadImageToFirebase = async (uri, folder = 'tickets') => {
  if (!uri) return null;

  try {
    const response = await fetch(uri);
    const blob = await response.blob();
    const randomId = Math.random().toString(36).substring(2, 9);
    const ownerId = auth.currentUser?.uid || 'guest';
    const fileName = `${folder}/${ownerId}/${Date.now()}_${randomId}.jpg`;
    const storageRef = ref(storage, fileName);

    await uploadBytes(storageRef, blob);
    const downloadUrl = await getDownloadURL(storageRef);
    return downloadUrl;
  } catch (error) {
    if (__DEV__) console.warn('Firebase Storage upload failed (falling back to local URI):', error?.message);
    // Return local URI so ticket save/submission does not fail
    return uri;
  }
};
