<?php

declare(strict_types=1);

namespace App\Core;

final class Response
{
    /** @var array<string, string> */
    private array $headers;

    private int $statusCode;

    /** @var array<string, mixed>|null */
    private ?array $payload;

    /**
     * @param array<string, mixed>|null $payload
     * @param int $statusCode
     * @param array<string, string> $headers
     */
    public function __construct(?array $payload, int $statusCode = 200, array $headers = [])
    {
        $this->payload = $payload;
        $this->statusCode = $statusCode;
        $this->headers = $headers;
    }

    /**
     * @param array<string, mixed> $payload
     * @param int $statusCode
     * @param array<string, string> $headers
     */
    public static function json(array $payload, int $statusCode = 200, array $headers = []): self
    {
        $defaultHeaders = [
            'Content-Type' => 'application/json; charset=UTF-8',
            'X-Content-Type-Options' => 'nosniff',
        ];

        return new self($payload, $statusCode, array_merge($defaultHeaders, $headers));
    }

    /**
     * @param mixed $data
     * @param array<string, string> $headers
     */
    public static function success(
        string $message = 'OK',
        mixed $data = null,
        int $statusCode = 200,
        array $headers = []
    ): self {
        return self::json([
            'success' => true,
            'message' => $message,
            'data' => $data ?? new \stdClass(),
        ], $statusCode, $headers);
    }

    /**
     * @param mixed $data
     * @param array<string, string> $headers
     */
    public static function error(
        string $message,
        int $statusCode = 400,
        mixed $data = null,
        array $headers = []
    ): self {
        return self::json([
            'success' => false,
            'message' => $message,
            'data' => $data,
        ], $statusCode, $headers);
    }

    /**
     * @param array<string, string> $headers
     */
    public static function noContent(array $headers = []): self
    {
        return new self(null, 204, $headers);
    }

    public function getStatusCode(): int
    {
        return $this->statusCode;
    }

    /**
     * @return array<string, string>
     */
    public function getHeaders(): array
    {
        return $this->headers;
    }

    /**
     * @return array<string, mixed>|null
     */
    public function getPayload(): ?array
    {
        return $this->payload;
    }

    public function withHeader(string $name, string $value): self
    {
        $clone = clone $this;
        $clone->headers[$name] = $value;
        return $clone;
    }

    /**
     * @param array<string, string> $headers
     */
    public function withHeaders(array $headers): self
    {
        $clone = clone $this;
        foreach ($headers as $name => $value) {
            $clone->headers[$name] = $value;
        }
        return $clone;
    }

    public function send(): void
    {
        if (!headers_sent()) {
            http_response_code($this->statusCode);
            foreach ($this->headers as $name => $value) {
                header($name . ': ' . $value, true);
            }
        }

        if ($this->statusCode === 204 || $this->payload === null) {
            return;
        }

        $encoded = json_encode($this->payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        if ($encoded === false) {
            if (!headers_sent()) {
                http_response_code(500);
                header('Content-Type: application/json; charset=UTF-8', true);
            }
            echo '{"success":false,"message":"Failed to encode JSON response","data":null}';
            return;
        }

        echo $encoded;
    }
}
