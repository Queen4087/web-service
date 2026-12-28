<?php

declare(strict_types=1);

namespace App\Core;

use InvalidArgumentException;

final class Validator
{
    /** @var array<string, array<int, string>> */
    private array $errors = [];

    /**
     * Validates an associative input array against field rules.
     * Supported rules: required, string, email, integer, numeric, minLength:<n>, maxLength:<n>.
     * Rules may be supplied as pipe-delimited strings or string arrays.
     *
     * @param array<string, mixed> $data
     * @param array<string, string|array<int, string>> $rules
     */
    public function validate(array $data, array $rules): bool
    {
        $this->errors = [];

        foreach ($rules as $field => $fieldRules) {
            $ruleList = $this->normalizeRuleList($fieldRules);
            $exists = array_key_exists($field, $data);
            $value = $exists ? $data[$field] : null;
            $isRequired = in_array('required', $ruleList, true);

            if ($isRequired && $this->isEmpty($exists, $value)) {
                $this->addError($field, sprintf('The %s field is required.', $field));
                continue;
            }

            // Skip optional fields that were omitted or left empty.
            if (!$isRequired && $this->isEmpty($exists, $value)) {
                continue;
            }

            foreach ($ruleList as $rule) {
                if ($rule === 'required') {
                    continue;
                }

                [$ruleName, $parameter] = $this->splitRule($rule);
                $this->applyRule($field, $value, $ruleName, $parameter);
            }
        }

        return $this->passes();
    }

    public function passes(): bool
    {
        return $this->errors === [];
    }

    public function fails(): bool
    {
        return !$this->passes();
    }

    /**
     * @return array<string, array<int, string>>
     */
    public function errors(): array
    {
        return $this->errors;
    }

    public function firstError(string $field): ?string
    {
        return $this->errors[$field][0] ?? null;
    }

    /**
     * @param string|array<int, string> $fieldRules
     * @return array<int, string>
     */
    private function normalizeRuleList(string|array $fieldRules): array
    {
        $items = is_string($fieldRules) ? explode('|', $fieldRules) : $fieldRules;
        $normalized = [];

        foreach ($items as $item) {
            $rule = trim((string) $item);
            if ($rule !== '') {
                $normalized[] = $rule;
            }
        }

        return $normalized;
    }

    /**
     * @return array{0: string, 1: string|null}
     */
    private function splitRule(string $rule): array
    {
        $parts = explode(':', $rule, 2);
        return [trim($parts[0]), isset($parts[1]) ? trim($parts[1]) : null];
    }

    private function isEmpty(bool $exists, mixed $value): bool
    {
        if (!$exists || $value === null) {
            return true;
        }

        if (is_string($value) && trim($value) === '') {
            return true;
        }

        if (is_array($value) && $value === []) {
            return true;
        }

        return false;
    }

    private function applyRule(string $field, mixed $value, string $ruleName, ?string $parameter): void
    {
        switch ($ruleName) {
            case 'string':
                if (!is_string($value)) {
                    $this->addError($field, sprintf('The %s field must be a string.', $field));
                }
                break;

            case 'email':
                if (!is_string($value) || filter_var($value, FILTER_VALIDATE_EMAIL) === false) {
                    $this->addError($field, sprintf('The %s field must be a valid email address.', $field));
                }
                break;

            case 'integer':
                $isValidInt = is_int($value)
                    || (is_string($value) && preg_match('/^-?\d+$/', trim($value)) === 1);
                if (!$isValidInt) {
                    $this->addError($field, sprintf('The %s field must be an integer.', $field));
                }
                break;

            case 'numeric':
                $isValidNumeric = (is_int($value) || is_float($value))
                    || (is_string($value) && is_numeric(trim($value)));
                if (!$isValidNumeric) {
                    $this->addError($field, sprintf('The %s field must be numeric.', $field));
                }
                break;

            case 'minLength':
                $min = $this->parseLengthParameter($ruleName, $parameter);
                if (!is_string($value)) {
                    $this->addError($field, sprintf('The %s field must be a string.', $field));
                } elseif ($this->stringLength($value) < $min) {
                    $this->addError(
                        $field,
                        sprintf('The %s field must be at least %d characters.', $field, $min)
                    );
                }
                break;

            case 'maxLength':
                $max = $this->parseLengthParameter($ruleName, $parameter);
                if (!is_string($value)) {
                    $this->addError($field, sprintf('The %s field must be a string.', $field));
                } elseif ($this->stringLength($value) > $max) {
                    $this->addError(
                        $field,
                        sprintf('The %s field must not exceed %d characters.', $field, $max)
                    );
                }
                break;

            default:
                throw new InvalidArgumentException(sprintf('Unsupported validation rule: %s', $ruleName));
        }
    }

    private function parseLengthParameter(string $ruleName, ?string $parameter): int
    {
        if ($parameter === null || preg_match('/^\d+$/', $parameter) !== 1) {
            throw new InvalidArgumentException(
                sprintf('Validation rule "%s" requires a non-negative integer parameter.', $ruleName)
            );
        }

        return (int) $parameter;
    }

    private function stringLength(string $value): int
    {
        return function_exists('mb_strlen') ? mb_strlen($value, 'UTF-8') : strlen($value);
    }

    private function addError(string $field, string $message): void
    {
        if (!isset($this->errors[$field])) {
            $this->errors[$field] = [];
        }

        $this->errors[$field][] = $message;
    }
}
