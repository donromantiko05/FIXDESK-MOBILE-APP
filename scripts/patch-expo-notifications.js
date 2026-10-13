const fs = require('fs');
const path = require('path');

const baseDir = path.join(__dirname, '..', 'node_modules', 'expo-notifications');

// 1. Patch warnOfExpoGoPushUsage
const warnFiles = [
  path.join(baseDir, 'build', 'warnOfExpoGoPushUsage.js'),
  path.join(baseDir, 'src', 'warnOfExpoGoPushUsage.ts'),
];
warnFiles.forEach((file) => {
  if (fs.existsSync(file)) {
    let content = fs.readFileSync(file, 'utf8');
    if (content.includes('throw new Error(message);')) {
      content = content.replace(
        'throw new Error(message);',
        'didWarn = true; if (__DEV__) console.warn(message);'
      );
      fs.writeFileSync(file, content, 'utf8');
      console.log('Patched warnOfExpoGoPushUsage in:', file);
    }
  }
});

// 2. Patch TopicSubscriptionModule.android.js
const topicModuleFile = path.join(baseDir, 'build', 'TopicSubscriptionModule.android.js');
if (fs.existsSync(topicModuleFile)) {
  const content = `import { requireOptionalNativeModule } from 'expo-modules-core';\nexport default requireOptionalNativeModule('ExpoTopicSubscriptionModule') || {};\n`;
  fs.writeFileSync(topicModuleFile, content, 'utf8');
  console.log('Patched TopicSubscriptionModule.android.js');
}

// 3. Patch PushTokenManager.native.js
const pushTokenModuleFile = path.join(baseDir, 'build', 'PushTokenManager.native.js');
if (fs.existsSync(pushTokenModuleFile)) {
  const content = `import { requireOptionalNativeModule } from 'expo-modules-core';\nexport default requireOptionalNativeModule('ExpoPushTokenManager') || {\n  addListener: () => ({ remove: () => {} }),\n  removeListeners: () => {},\n};\n`;
  fs.writeFileSync(pushTokenModuleFile, content, 'utf8');
  console.log('Patched PushTokenManager.native.js');
}

// 4. Patch ServerRegistrationModule.native.js
const serverRegModuleFile = path.join(baseDir, 'build', 'ServerRegistrationModule.native.js');
if (fs.existsSync(serverRegModuleFile)) {
  const content = `import { requireOptionalNativeModule } from 'expo-modules-core';\nexport default requireOptionalNativeModule('NotificationsServerRegistrationModule') || {};\n`;
  fs.writeFileSync(serverRegModuleFile, content, 'utf8');
  console.log('Patched ServerRegistrationModule.native.js');
}
