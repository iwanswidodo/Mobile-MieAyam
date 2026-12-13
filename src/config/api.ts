import {NativeModules} from 'react-native';

// Supplied by Android BuildConfig via android/app/build.gradle.
// Override at build time with -PAPI_BASE_URL=https://your-api-domain.
export const API_BASE_URL: string = NativeModules.RongtaPrinter?.API_BASE_URL ?? '';
