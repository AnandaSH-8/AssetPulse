# Architecture rules
- Signup OTP resends from every app screen use the signup-resend function, whose atomic server quota persists across browsers; never call Auth resend directly in frontend code.
- Username availability is exposed only through the boolean-only username-availability Edge Function; its database lookup is service-role-only and a case-insensitive unique index enforces uniqueness atomically.
