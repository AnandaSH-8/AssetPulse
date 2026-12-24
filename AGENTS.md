# Architecture rules
- Signup OTP resends from every app screen use the signup-resend function, whose atomic server quota persists across browsers; never call Auth resend directly in frontend code.
