// CSS 파일을 부수 효과로 import할 수 있게 한다(Vite가 번들에 넣는다).
declare module '*.css';
declare module '*.webp' { const url: string; export default url; }
declare module '*.svg' { const url: string; export default url; }
