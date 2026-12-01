output "app_url" {
  value = "http://${aws_instance.app.public_dns}:8050/"
}

output "instance_id" {
  value = aws_instance.app.id
}

output "bucket" {
  value = aws_s3_bucket.files.bucket
}

output "connect_command" {
  value = "aws ssm start-session --target ${aws_instance.app.id}"
}

output "deploy_steps" {
  value = <<-EOT
    ./gradlew bootJar
    aws s3 cp build/libs/notes-app.jar s3://${aws_s3_bucket.files.bucket}/releases/notes-app.jar
    aws ssm send-command --instance-ids ${aws_instance.app.id} --document-name AWS-RunShellScript \
      --parameters 'commands=["sudo /opt/notes-app/deploy.sh ${aws_s3_bucket.files.bucket}"]'
  EOT
}

output "github_deploy_role_arn" {
  value = var.github_repo == "" ? "(not created)" : aws_iam_role.github_deploy[0].arn
}
