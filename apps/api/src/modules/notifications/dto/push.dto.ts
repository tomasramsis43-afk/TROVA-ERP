import { IsIn, IsString, Matches, MaxLength } from 'class-validator';

/** An Expo push token: ExponentPushToken[...] (or the newer ExpoPushToken[...]). */
const EXPO_TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$/;

export class RegisterPushDeviceDto {
  @IsString() @MaxLength(200) @Matches(EXPO_TOKEN)
  token!: string;

  @IsIn(['android', 'ios'])
  platform!: string;
}

export class RemovePushDeviceDto {
  @IsString() @MaxLength(200)
  token!: string;
}
