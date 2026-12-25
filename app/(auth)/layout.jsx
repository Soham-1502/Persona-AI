import GoogleOAuthWrapper from '@/app/components/shared/provider/GoogleOAuthProvider';

// Google's login script is only loaded on these pages
export default function AuthLayout({ children }) {
  return <GoogleOAuthWrapper>{children}</GoogleOAuthWrapper>;
}
