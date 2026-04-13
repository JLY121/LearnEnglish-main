from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


def validate_password_bytes(value: str) -> str:
  # bcrypt only supports up to 72 bytes. Enforce this early and return a clear 422 response.
  if len(value.encode("utf-8")) > 72:
    raise ValueError("密码过长，请控制在 72 字节以内")
  return value


class RegisterRequest(BaseModel):
  username: str = Field(min_length=2, max_length=50)
  email: EmailStr
  password: str = Field(min_length=6, max_length=128)

  @field_validator("password")
  @classmethod
  def password_byte_limit(cls, value: str) -> str:
    return validate_password_bytes(value)


class LoginRequest(BaseModel):
  email: EmailStr
  password: str = Field(min_length=6, max_length=128)

  @field_validator("password")
  @classmethod
  def password_byte_limit(cls, value: str) -> str:
    return validate_password_bytes(value)


class TokenResponse(BaseModel):
  access_token: str
  token_type: str = "bearer"


class UserResponse(BaseModel):
  model_config = ConfigDict(from_attributes=True)

  id: int
  username: str
  email: EmailStr

