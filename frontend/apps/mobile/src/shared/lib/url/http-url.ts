const HTTP_URL = /^https?:\/\/[^\s/?#]+\S*$/i;

export const isHttpUrl = (value: string): boolean => HTTP_URL.test(value.trim());
