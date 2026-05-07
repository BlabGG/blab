package storage

import (
	"bytes"
	"context"
	"strings"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"

	"github.com/dlett/blab/server/pkg/observability"
)

// S3 stores files in an S3-compatible object store.
type S3 struct {
	client    *s3.Client
	bucket    string
	keyPrefix string // prepended to all object keys
	baseURL   string // public base URL for objects
}

// S3Config holds the configuration needed to create an S3 adapter.
type S3Config struct {
	Bucket    string
	Region    string
	AccessKey string
	SecretKey string
	Endpoint  string // optional, for S3-compatible services
	CDNUrl    string // optional, custom base URL
	KeyPrefix string // optional, prepended to all object keys (e.g. "myteam/")
}

// NewS3 creates an S3 storage adapter.
func NewS3(cfg S3Config) *S3 {
	opts := func(o *s3.Options) {
		o.Region = cfg.Region
		o.Credentials = credentials.NewStaticCredentialsProvider(cfg.AccessKey, cfg.SecretKey, "")
		if cfg.Endpoint != "" {
			o.BaseEndpoint = aws.String(cfg.Endpoint)
			o.UsePathStyle = true
		}
	}

	client := s3.New(s3.Options{}, opts)

	baseURL := cfg.CDNUrl
	if baseURL == "" {
		if cfg.Endpoint != "" {
			baseURL = strings.TrimRight(cfg.Endpoint, "/") + "/" + cfg.Bucket
		} else {
			baseURL = "https://" + cfg.Bucket + ".s3." + cfg.Region + ".amazonaws.com"
		}
	}
	baseURL = strings.TrimRight(baseURL, "/")

	return &S3{client: client, bucket: cfg.Bucket, keyPrefix: cfg.KeyPrefix, baseURL: baseURL}
}

func (s *S3) Save(ctx context.Context, key string, data []byte, contentType string) error {
	spanCtx, span := observability.StartSpan(ctx, "aws.s3.put_object", "save file")
	_, err := s.client.PutObject(spanCtx, &s3.PutObjectInput{
		Bucket:       aws.String(s.bucket),
		Key:          aws.String(s.keyPrefix + key),
		Body:         bytes.NewReader(data),
		ContentType:  aws.String(contentType),
		CacheControl: aws.String(CacheControlForKey(key)),
	})
	observability.FinishSpan(span, err)
	return err
}

func (s *S3) Delete(ctx context.Context, key string) error {
	spanCtx, span := observability.StartSpan(ctx, "aws.s3.delete_object", "delete file")
	_, err := s.client.DeleteObject(spanCtx, &s3.DeleteObjectInput{
		Bucket: aws.String(s.bucket),
		Key:    aws.String(s.keyPrefix + key),
	})
	observability.FinishSpan(span, err)
	return err
}

func (s *S3) URL(key string) string {
	return s.baseURL + "/" + s.keyPrefix + key
}
