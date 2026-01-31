
// Vercel/Netlify 같은 배포 환경에서 환경 변수를 사용해 firebaseConfig.ts 파일을 생성하는 스크립트
const fs = require('fs');

// 환경 변수 이름은 Vercel 프로젝트 설정에 입력하는 이름과 정확히 일치해야 합니다.
const firebaseConfig = {
  apiKey: process.env.VITE_FIREBASE_API_KEY,
  authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: process.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.VITE_FIREBASE_APP_ID,
  measurementId: process.env.VITE_FIREBASE_MEASUREMENT_ID,
};

// 모든 환경 변수가 존재하는지 확인
const missingVars = Object.entries(firebaseConfig)
  .filter(([key, value]) => !value && key !== 'measurementId') // measurementId는 선택사항
  .map(([key]) => key);

if (missingVars.length > 0) {
  console.error(`Error: Missing required environment variables: ${missingVars.join(', ')}`);
  process.exit(1); // 빌드 실패 처리
}

const configContent = `
// 이 파일은 배포 시 generate-config.js에 의해 자동으로 생성됩니다.
// 절대로 직접 수정하거나 Git에 커밋하지 마세요.
export const firebaseConfig = ${JSON.stringify(firebaseConfig, null, 2)};
`;

try {
  fs.writeFileSync('firebaseConfig.ts', configContent);
  console.log('firebaseConfig.ts has been generated successfully.');
} catch (error) {
  console.error('Error generating firebaseConfig.ts:', error);
  process.exit(1);
}
